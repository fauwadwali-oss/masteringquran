import { readFileSync } from "node:fs";
import path from "node:path";
import { AuthApiError, AuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exchangeCodeKeepingVerifier, linkErrorMessage, parseAuthCallback } from "@/lib/social-auth";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

class MemoryStorage {
    private items = new Map<string, string>();
    get length() { return this.items.size; }
    key(index: number) { return [...this.items.keys()][index] ?? null; }
    getItem(key: string) { return this.items.get(key) ?? null; }
    setItem(key: string, value: string) { this.items.set(key, String(value)); }
    removeItem(key: string) { this.items.delete(key); }
    clear() { this.items.clear(); }
}

// Acts like supabase-js: the saved secret is deleted after any answer from the server.
function fakeClient(key: string, result: { session?: object; error?: Error }) {
    const exchangeCodeForSession = async () => {
        localStorage.removeItem(key);
        return result.error
            ? { data: { session: null, user: null }, error: result.error }
            : { data: { session: result.session, user: {} }, error: null };
    };
    return { auth: { exchangeCodeForSession } } as unknown as SupabaseClient;
}

describe("parseAuthCallback", () => {
    it("reads a PKCE code from the app deep link", () => {
        expect(parseAuthCallback("masteringquran://auth/callback?code=abc").code).toBe("abc");
    });

    it("never reads raw session tokens", () => {
        const parsed = parseAuthCallback("masteringquran://auth/callback#access_token=a&refresh_token=b&type=recovery");
        expect(parsed).toEqual({ code: null, tokenHash: null, type: "recovery", errorCode: null });
        expect(Object.keys(parsed)).not.toContain("accessToken");
    });

    it("reads a website token_hash link and only known types", () => {
        expect(parseAuthCallback("https://masteringquran.com/auth/callback?token_hash=h1&type=email")).toMatchObject({ tokenHash: "h1", type: "email" });
        expect(parseAuthCallback("https://masteringquran.com/auth/callback?token_hash=h1&type=admin").type).toBeNull();
    });

    it("finds errors in the query or the fragment", () => {
        expect(parseAuthCallback("https://x.test/auth/callback?error=access_denied&error_code=otp_expired").errorCode).toBe("otp_expired");
        expect(parseAuthCallback("https://x.test/auth/callback?a=1#error=server_error").errorCode).toBe("server_error");
        expect(parseAuthCallback("not a url")).toEqual({ code: null, tokenHash: null, type: null, errorCode: null });
    });
});

describe("linkErrorMessage", () => {
    it("explains links opened on another device", () => {
        expect(linkErrorMessage("pkce_code_verifier_not_found")).toMatch(/same device/);
        expect(linkErrorMessage("otp_expired")).toMatch(/expired/);
        expect(linkErrorMessage(null)).toMatch(/could not sign you in/);
    });
});

describe("exchangeCodeKeepingVerifier", () => {
    const key = "sb-test-auth-token-code-verifier";
    beforeEach(() => {
        (globalThis as { localStorage?: Storage }).localStorage = new MemoryStorage() as unknown as Storage;
    });
    afterEach(() => {
        delete (globalThis as { localStorage?: Storage }).localStorage;
    });

    it("returns the session and spots password reset links", async () => {
        localStorage.setItem(key, "secret/PASSWORD_RECOVERY");
        const result = await exchangeCodeKeepingVerifier(fakeClient(key, { session: { access_token: "t" } }), key, "code");
        expect(result.recovery).toBe(true);
        expect(localStorage.getItem(key)).toBeNull();
    });

    it("keeps the secret after a network failure so the link can be tried again", async () => {
        localStorage.setItem(key, "secret");
        const client = fakeClient(key, { error: new AuthRetryableFetchError("offline", 0) });
        await expect(exchangeCodeKeepingVerifier(client, key, "code")).rejects.toThrow("offline");
        expect(localStorage.getItem(key)).toBe("secret");
    });

    it("keeps the secret when the code belongs to the other sign-in client", async () => {
        localStorage.setItem(key, "secret");
        const client = fakeClient(key, { error: new AuthApiError("mismatch", 400, "bad_code_verifier") });
        await expect(exchangeCodeKeepingVerifier(client, key, "code")).rejects.toThrow("mismatch");
        expect(localStorage.getItem(key)).toBe("secret");
    });

    it("drops the secret when the code is used up", async () => {
        localStorage.setItem(key, "secret");
        const client = fakeClient(key, { error: new AuthApiError("gone", 404, "flow_state_not_found") });
        await expect(exchangeCodeKeepingVerifier(client, key, "code")).rejects.toThrow("gone");
        expect(localStorage.getItem(key)).toBeNull();
    });
});

describe("auth configuration", () => {
    it("main client uses PKCE and never takes a session from the URL by itself", () => {
        const source = read("client/src/lib/supabase.ts");
        expect(source).toMatch(/flowType: "pkce"/);
        expect(source).toMatch(/detectSessionInUrl: false/);
    });

    it("deep link code never passes URL tokens to setSession", () => {
        const source = read("client/src/contexts/AuthContext.tsx");
        expect(source).not.toMatch(/access_token: accessToken/);
        expect(source).not.toMatch(/params\.get\("access_token"\)/);
    });

    it.each([
        ["magic-link.html", "email"],
        ["confirm-signup.html", "email"],
        ["reset-password.html", "recovery"],
    ])("%s sends the apps a PKCE link and the website a token_hash link", (file, type) => {
        const html = read(`supabase/templates/${file}`);
        expect(html).toContain('{{ if eq .RedirectTo "masteringquran://auth/callback" }}{{ .ConfirmationURL }}');
        expect(html).toContain(`{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=${type}`);
        expect(html).toContain(`{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=${type}`);
        expect(html).not.toContain('href="{{ .ConfirmationURL }}"');
    });
});

describe("android hardening", () => {
    const manifest = read("android/app/src/main/AndroidManifest.xml");

    it("keeps the WebView (Supabase session) out of backups", () => {
        expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
        expect(manifest).toContain('android:fullBackupContent="@xml/backup_rules"');
        const rules = read("android/app/src/main/res/xml/data_extraction_rules.xml");
        expect(rules.match(/<exclude domain="root" path="app_webview" \/>/g)).toHaveLength(2);
        expect(read("android/app/src/main/res/xml/backup_rules.xml")).toContain('<exclude domain="root" path="app_webview" />');
    });

    it("FileProvider shares only the cache folder the share plugin writes to", () => {
        const paths = read("android/app/src/main/res/xml/file_paths.xml");
        expect(paths).not.toContain("external-path");
        expect(paths).toContain('<cache-path name="shared" path="shared/" />');
        expect(read("android/app/src/main/java/com/nusratwaliventures/masteringquran/ShareFilePlugin.java")).toContain('new File(getContext().getCacheDir(), "shared")');
    });

    it("widget receiver stays private while listening for clock changes", () => {
        const receiver = manifest.slice(manifest.indexOf('android:name=".VerseWidget"'), manifest.indexOf("</receiver>"));
        expect(receiver).toContain('android:exported="false"');
        expect(receiver).toContain("android.intent.action.TIMEZONE_CHANGED");
        expect(receiver).toContain("android.intent.action.TIME_SET");
    });
});
