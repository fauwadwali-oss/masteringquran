// Google and Apple sign-in. A button is offered only while its provider is switched on in Supabase.
// Also the helpers that finish a sign-in link (email or Google) safely.
import { createClient, isAuthRetryableFetchError, type EmailOtpType, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase-config";

export type SocialProvider = "google" | "apple";

interface AppleCredential {
    identityToken: string;
    nonce: string;
    authorizationCode: string;
    name: string;
}

const AppleSignIn = registerPlugin<{ authorize(): Promise<AppleCredential> }>("AppleSignIn");

export const isIosApp = () => Capacitor.getPlatform() === "ios";

// Apple on the web and Android needs a Services ID and secret in Supabase; the iPhone app does not.
const APPLE_WEB_ENABLED = import.meta.env.VITE_APPLE_WEB_SIGNIN === "1";

let enabled: Promise<SocialProvider[]> | null = null;

export function enabledProviders(): Promise<SocialProvider[]> {
    enabled ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then(({ external }: { external?: Record<string, boolean> }) => {
            const list: SocialProvider[] = [];
            if (external?.apple && (isIosApp() || APPLE_WEB_ENABLED)) list.push("apple");
            if (external?.google) list.push("google");
            return list;
        })
        .catch(() => {
            enabled = null; // Offline: ask again next time.
            return [];
        });
    return enabled;
}

/** The system Apple sheet. Throws an error with code "cancelled" when the reader closes it. */
export const appleCredential = () => AppleSignIn.authorize();

// In the apps the browser hands back a one-time code, which only works together with the secret
// this client keeps on the device. Other apps registering the same link cannot use it.
const OAUTH_STORAGE_KEY = "mq-oauth";
const OAUTH_VERIFIER_KEY = `${OAUTH_STORAGE_KEY}-code-verifier`;

function pkceClient() {
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { flowType: "pkce", storageKey: OAUTH_STORAGE_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    });
}

export async function openProviderInBrowser(provider: SocialProvider, redirectTo: string): Promise<void> {
    const { data, error } = await pkceClient().auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
    if (error) throw error;
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url: data.url, presentationStyle: "popover" });
}

export async function closeProviderBrowser(): Promise<void> {
    try {
        const { Browser } = await import("@capacitor/browser");
        await Browser.close();
    } catch { /* Not open, or already closed by the system (Android). */ }
}

/** True when this device started a Google or Apple sign-in in the system browser that hasn't finished. */
export const hasProviderVerifier = () => readStorage(OAUTH_VERIFIER_KEY) !== null;

export async function exchangeProviderCode(code: string): Promise<Session> {
    const { session } = await exchangeCodeKeepingVerifier(pkceClient(), OAUTH_VERIFIER_KEY, code);
    // Only now, once it worked: the main client keeps the session from here.
    removeStorage(OAUTH_STORAGE_KEY);
    return session;
}

// ---- Finishing sign-in links -------------------------------------------------------------

const EMAIL_LINK_TYPES: readonly EmailOtpType[] = ["email", "magiclink", "signup", "recovery", "email_change", "invite"];

export interface AuthCallbackParams {
    /** PKCE one-time code (email links in the apps, Google everywhere). */
    code: string | null;
    /** One-time email token (email links on the website). */
    tokenHash: string | null;
    type: EmailOtpType | null;
    errorCode: string | null;
}

/**
 * Reads the sign-in values from a callback URL, query or fragment. Raw access or refresh
 * tokens are deliberately not read: a link carrying them is never trusted.
 */
export function parseAuthCallback(url: string): AuthCallbackParams {
    const empty: AuthCallbackParams = { code: null, tokenHash: null, type: null, errorCode: null };
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return empty;
    }
    const params = new URLSearchParams(parsed.search);
    new URLSearchParams(parsed.hash.replace(/^#/, "")).forEach((value, key) => {
        if (!params.has(key)) params.set(key, value);
    });
    const type = params.get("type");
    return {
        code: params.get("code") || null,
        tokenHash: params.get("token_hash") || null,
        type: EMAIL_LINK_TYPES.includes(type as EmailOtpType) ? (type as EmailOtpType) : null,
        errorCode: params.get("error_code") || params.get("error") || null,
    };
}

/** Codes for a link that can't finish on this device or browser (no matching saved secret). */
const OTHER_DEVICE_CODES = new Set(["pkce_code_verifier_not_found", "bad_code_verifier", "flow_state_not_found", "flow_state_expired"]);

/** What to tell the reader when an email or sign-in link didn't work. */
export function linkErrorMessage(code: string | null): string {
    if (code === "otp_expired") return "This email link has expired or was already used. Please request a new one.";
    if (code && OTHER_DEVICE_CODES.has(code)) {
        return "This link has to be opened on the same device and browser where you asked for it, and only once. "
            + "Please request a new one there. If you were confirming a new account, your email is confirmed: sign in with your password.";
    }
    return "We could not sign you in with that link. Please try again.";
}

function readStorage(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStorage(key: string, value: string) {
    try {
        localStorage.setItem(key, value);
    } catch { /* Storage is blocked. */ }
}

export function removeStorage(key: string) {
    try {
        localStorage.removeItem(key);
    } catch { /* Storage is blocked. */ }
}

export const hasStoredVerifier = (verifierKey: string) => readStorage(verifierKey) !== null;

/**
 * Trades a PKCE code for a session. supabase-js deletes the saved secret after any answer, so it
 * is put back when the code is still good: a network or server hiccup (try again), or a code that
 * belongs to the other sign-in client on this device.
 */
export async function exchangeCodeKeepingVerifier(
    client: SupabaseClient,
    verifierKey: string,
    code: string,
): Promise<{ session: Session; recovery: boolean }> {
    const saved = readStorage(verifierKey);
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error || !data.session) {
        const retryable = isAuthRetryableFetchError(error) || error?.code === "bad_code_verifier";
        if (saved && retryable && readStorage(verifierKey) === null) writeStorage(verifierKey, saved);
        throw error ?? new Error("No session returned");
    }
    // Password reset links save the secret as "<secret>/PASSWORD_RECOVERY".
    return { session: data.session, recovery: Boolean(saved?.endsWith("/PASSWORD_RECOVERY")) };
}
