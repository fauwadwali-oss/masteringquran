// Auth provider — cross-platform session management via Supabase.
// Same contract works in React Native with @supabase/supabase-js.

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { hasStoredSupabaseSession, isSupabaseConfigured } from "@/lib/supabase-config";
import { describeAuthError, type AuthResult } from "@/lib/auth-errors";
import { trackAuth } from "@/lib/auth-analytics";
import { toast } from "sonner";
import { apiUrl } from "@/lib/api";
import { appShortcutPath } from "@/lib/app-shortcuts";
import {
    appleCredential,
    closeProviderBrowser,
    exchangeCodeKeepingVerifier,
    exchangeProviderCode,
    hasProviderVerifier,
    hasStoredVerifier,
    isIosApp,
    linkErrorMessage,
    openProviderInBrowser,
    parseAuthCallback,
    removeStorage,
    type SocialProvider,
} from "@/lib/social-auth";
import { clearLocalStudyData } from "@/lib/local-data";

interface AuthContextValue {
    user: User | null;
    session: Session | null;
    loading: boolean;
    configured: boolean;
    /** True while the user arrived from a password reset link and still needs to choose a new password. */
    recoveryPending: boolean;
    signInWithEmail: (email: string, redirectTo?: string) => Promise<AuthResult>;
    /** Google or Apple. On the web this leaves the page; in the apps it opens the system browser or Apple sheet. */
    signInWithProvider: (provider: SocialProvider) => Promise<AuthResult & { cancelled?: boolean }>;
    signUpWithPassword: (email: string, password: string) => Promise<AuthResult & { needsConfirmation?: boolean }>;
    signInWithPassword: (email: string, password: string) => Promise<AuthResult>;
    resendConfirmation: (email: string) => Promise<AuthResult>;
    sendPasswordReset: (email: string) => Promise<AuthResult>;
    updatePassword: (password: string) => Promise<AuthResult>;
    /** False when the server could not be reached, so the person is still signed in. */
    signOut: () => Promise<boolean>;
    /** Permanently deletes the signed-in account and its data. */
    deleteAccount: () => Promise<AuthResult & { appleStillLinked?: boolean }>;
}

const Ctx = createContext<AuthContextValue | null>(null);
const MOBILE_AUTH_CALLBACK = "masteringquran://auth/callback";
export const RESET_PASSWORD_PATH = "/auth/reset-password";
// The page URL as it was on load, before the sign-in code is stripped from it.
const INITIAL_URL = typeof window !== "undefined" ? window.location.href : "";
// Why the email or sign-in link on this page load failed, once that is known.
let linkError: string | null = null;

/** Error code from an email link that failed (for example "otp_expired"), if the page was opened from one. */
export function initialAuthUrlError(): string | null {
    return parseAuthCallback(INITIAL_URL).errorCode ?? linkError;
}

export { linkErrorMessage };

function isNativePlatform(): boolean {
    const capacitor = (window as typeof window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return Boolean(capacitor?.isNativePlatform?.());
}

// Every email link (magic link, sign-up confirmation, password reset) lands on the
// same callback that already works, so no new redirect URLs need allow-listing.
// The email templates send the apps a PKCE code and the website a token_hash (supabase/templates).
function authRedirectUrl(): string {
    return isNativePlatform() ? MOBILE_AUTH_CALLBACK : `${window.location.origin}/auth/callback`;
}

// Move React Router to a new path from outside the router (deep links).
function routeTo(path: string) {
    window.history.replaceState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
}

type LinkResult = { session: Session; recovery: boolean };
type SupabaseModule = typeof import("@/lib/supabase");

function codeError(code: string): Error {
    return Object.assign(new Error(code), { code });
}

// Apps: only a PKCE code is accepted, and only with a secret this device saved when it asked for
// the link. Email links use the main client's secret, Google the browser sign-in client's.
async function completeMobileSignIn({ supabase, AUTH_STORAGE_KEY }: SupabaseModule, url: string): Promise<LinkResult> {
    const { code } = parseAuthCallback(url);
    if (!code) throw codeError("no_code");
    const emailVerifier = `${AUTH_STORAGE_KEY}-code-verifier`;
    const attempts: Array<() => Promise<LinkResult>> = [];
    if (hasStoredVerifier(emailVerifier)) attempts.push(() => exchangeCodeKeepingVerifier(supabase, emailVerifier, code));
    if (hasProviderVerifier()) {
        attempts.push(async () => {
            const { access_token, refresh_token } = await exchangeProviderCode(code);
            const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
            if (error) throw error;
            if (!data.session) throw codeError("no_session");
            return { session: data.session, recovery: false };
        });
    }
    if (attempts.length === 0) throw codeError("pkce_code_verifier_not_found");
    let lastError: unknown = null;
    for (const attempt of attempts) {
        try {
            return await attempt();
        } catch (error) {
            lastError = error;
            // The code belongs to the other client: try that one. Anything else is final.
            if ((error as { code?: string })?.code !== "bad_code_verifier") break;
        }
    }
    throw lastError;
}

// Website: a token_hash from the email templates, or a PKCE code (Google, or emails sent with
// the default template) that only this browser can redeem. Bare tokens in the URL are ignored.
let webLink: Promise<{ recovery: boolean } | null> | null = null;
let webLinkApplied = false;
// Deep links already handled in this app session.
const handledAuthUrls = new Set<string>();

async function completeWebLink({ supabase, AUTH_STORAGE_KEY }: SupabaseModule, url: string): Promise<{ recovery: boolean } | null> {
    const { code, tokenHash, type, errorCode } = parseAuthCallback(url);
    const onCallback = new URL(url).pathname === "/auth/callback";
    if (errorCode || !(tokenHash || (code && onCallback))) return null;
    // Keep one-time values out of history, logs and later page views.
    const clean = new URL(window.location.href);
    for (const key of ["code", "token_hash", "type"]) clean.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", clean.pathname + clean.search + clean.hash);
    const emailVerifier = `${AUTH_STORAGE_KEY}-code-verifier`;
    try {
        if (tokenHash) {
            if (!type) throw codeError("bad_link_type");
            const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
            if (error) throw error;
            removeStorage(emailVerifier); // Saved when the link was asked for; not needed for this kind.
            return { recovery: type === "recovery" };
        }
        if (!code || !hasStoredVerifier(emailVerifier)) throw codeError("pkce_code_verifier_not_found");
        const { recovery } = await exchangeCodeKeepingVerifier(supabase, emailVerifier, code);
        return { recovery };
    } catch (error) {
        console.error("Could not complete sign-in from the link", error);
        linkError = (error as { code?: string })?.code ?? "exchange_failed";
        return null;
    }
}

// New accounts only (matches WELCOME_CUTOFF in functions/api/welcome.ts), so existing users are never emailed.
const WELCOME_CUTOFF = Date.parse("2026-10-28T00:00:00Z");

function maybeSendWelcome(session: Session) {
    const user = session.user;
    if (!user.email_confirmed_at || user.user_metadata?.welcome_sent_at) return;
    if (Date.parse(user.created_at) < WELCOME_CUTOFF) return;
    const key = `mq-welcome-tried-${user.id}`;
    try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, "1");
    } catch { /* Fall through: the server makes it send once anyway. */ }
    void fetch(apiUrl("/api/welcome"), { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { sent?: boolean } | null) => {
            if (body?.sent) trackAuth("welcome_email_sent", { user_id: user.id });
        })
        .catch(() => { /* Welcome email is best effort. */ });
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        if (session) maybeSendWelcome(session);
    }, [session]);
    // Set only after a password reset link was actually redeemed (never from the URL alone).
    const [recoveryPending, setRecoveryPending] = useState(false);
    const configured = isSupabaseConfigured();

    // Signed-out visitors do not load the sign-in library until they need it. After signing in,
    // listen for changes so the session keeps its refreshed token.
    const [listen, setListen] = useState(() =>
        isNativePlatform() ||
        window.location.pathname === "/auth/callback" ||
        /[?#&](?:code|token_hash)=/.test(INITIAL_URL) ||
        hasStoredSupabaseSession(),
    );
    useEffect(() => {
        if (session) setListen(true);
    }, [session]);

    useEffect(() => {
        if (!configured) {
            setLoading(false);
            return;
        }
        const nativePlatform = isNativePlatform();
        if (!listen) {
            setLoading(false);
            return;
        }

        let cancelled = false;
        let unsubscribe: (() => void) | null = null;
        let appUrlListener: { remove: () => Promise<void> } | null = null;
        void import("@/lib/supabase").then(async (supabaseModule) => {
            const { supabase } = supabaseModule;
            if (cancelled) return;
            if (!nativePlatform) {
                // Once per page load, even if this effect runs twice: each link works only once.
                webLink ??= completeWebLink(supabaseModule, INITIAL_URL);
                const link = await webLink;
                if (cancelled) return;
                if (link?.recovery && !webLinkApplied) {
                    webLinkApplied = true;
                    setRecoveryPending(true);
                    if (window.location.pathname !== "/auth/callback") routeTo(RESET_PASSWORD_PATH);
                }
            }
            const { data } = await supabase.auth.getSession();
            if (cancelled) return;
            setSession(data.session ?? null);
            setLoading(false);
            const { data: authListener } = supabase.auth.onAuthStateChange((event, newSession) => {
                if (event === "PASSWORD_RECOVERY") setRecoveryPending(true);
                setSession(newSession);
            });
            unsubscribe = () => authListener.subscription.unsubscribe();

            if (!nativePlatform) return;
            const { App: CapacitorApp } = await import("@capacitor/app");
            const finish = async (url: string) => {
                const shortcut = appShortcutPath(url);
                if (shortcut) {
                    routeTo(shortcut);
                    return;
                }
                if (!url.startsWith(MOBILE_AUTH_CALLBACK)) return;
                // A cold start can deliver the same link twice (launch URL and appUrlOpen); codes work once.
                if (handledAuthUrls.has(url)) return;
                handledAuthUrls.add(url);
                const { errorCode } = parseAuthCallback(url);
                void closeProviderBrowser();
                try {
                    // Closed the Google page without signing in.
                    if (errorCode === "access_denied") return;
                    if (errorCode) throw codeError(errorCode);
                    const { session: newSession, recovery } = await completeMobileSignIn(supabaseModule, url);
                    setSession(newSession);
                    trackAuth(recovery ? "password_reset_link_open" : "auth_callback_success", { source: "deep_link", user_id: newSession.user.id });
                    if (recovery) {
                        setRecoveryPending(true);
                        routeTo(RESET_PASSWORD_PATH);
                    } else {
                        routeTo("/");
                    }
                } catch (error) {
                    console.error("Could not complete mobile sign-in", error);
                    const failure = errorCode ?? (error as { code?: string })?.code ?? "exchange_failed";
                    trackAuth("auth_callback_error", { source: "deep_link", error_code: failure });
                    toast.error(linkErrorMessage(failure));
                    routeTo(failure === "otp_expired" ? "/?auth_error=expired" : "/?auth_error=1");
                }
            };
            appUrlListener = await CapacitorApp.addListener("appUrlOpen", ({ url }) => void finish(url));
            const launchUrl = await CapacitorApp.getLaunchUrl();
            if (launchUrl?.url) await finish(launchUrl.url);
        }).catch((error) => {
            console.error("Could not initialize authentication", error);
            if (!cancelled) setLoading(false);
        });

        return () => {
            cancelled = true;
            unsubscribe?.();
            void appUrlListener?.remove();
        };
    }, [configured, listen]);

    const signInWithEmail = async (email: string, redirectTo?: string): Promise<AuthResult> => {
        if (!configured) return { error: "Sign-in is not available right now. Please try again later." };
        const { supabase } = await import("@/lib/supabase");
        const { error } = await supabase.auth.signInWithOtp({
            email,
            options: { emailRedirectTo: redirectTo || authRedirectUrl(), shouldCreateUser: true },
        });
        return error ? describeAuthError(error) : { error: null };
    };

    const signInWithProvider = async (provider: SocialProvider): Promise<AuthResult & { cancelled?: boolean }> => {
        const failed = { error: `${provider === "apple" ? "Apple" : "Google"} sign-in did not finish. Please try again.` };
        if (!configured) return failed;
        try {
            const { supabase } = await import("@/lib/supabase");
            if (provider === "apple" && isIosApp()) {
                const credential = await appleCredential();
                const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: credential.identityToken, nonce: credential.nonce });
                if (error) return { ...failed, code: error.code };
                // Apple gives the name only the first time, so keep it now.
                if (credential.name) await supabase.auth.updateUser({ data: { full_name: credential.name } }).catch(() => undefined);
                setSession(data.session);
                return { error: null, userId: data.user?.id };
            }
            if (isNativePlatform()) {
                await openProviderInBrowser(provider, MOBILE_AUTH_CALLBACK);
                return { error: null };
            }
            const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: authRedirectUrl() } });
            return error ? { ...failed, code: error.code } : { error: null };
        } catch (e) {
            if ((e as { code?: string })?.code === "cancelled") return { error: null, cancelled: true };
            return failed;
        }
    };

    const signUpWithPassword = async (email: string, password: string) => {
        if (!configured) return { error: "Sign-up is not available right now. Please try again later." };
        const { supabase } = await import("@/lib/supabase");
        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: authRedirectUrl() },
        });
        if (error) return { ...describeAuthError(error) };
        // With email confirmation on, Supabase hides existing accounts by returning a
        // user with no identities instead of an error.
        if (data.user && (data.user.identities?.length ?? 0) === 0) {
            return {
                error: "This email already has an account. Sign in instead, or use Forgot password to set a new password.",
                code: "user_already_exists",
            };
        }
        if (data.session) setSession(data.session);
        return { error: null, needsConfirmation: !data.session, userId: data.user?.id };
    };

    const signInWithPassword = async (email: string, password: string): Promise<AuthResult> => {
        if (!configured) return { error: "Sign-in is not available right now. Please try again later." };
        const { supabase } = await import("@/lib/supabase");
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) return describeAuthError(error);
        setSession(data.session);
        return { error: null, userId: data.user?.id };
    };

    const resendConfirmation = async (email: string): Promise<AuthResult> => {
        if (!configured) return { error: "Sign-in is not available right now. Please try again later." };
        const { supabase } = await import("@/lib/supabase");
        const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: authRedirectUrl() } });
        return error ? describeAuthError(error) : { error: null };
    };

    const sendPasswordReset = async (email: string): Promise<AuthResult> => {
        if (!configured) return { error: "Password reset is not available right now. Please try again later." };
        const { supabase } = await import("@/lib/supabase");
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl() });
        return error ? describeAuthError(error) : { error: null };
    };

    const updatePassword = async (password: string): Promise<AuthResult> => {
        if (!configured) return { error: "Password reset is not available right now. Please try again later." };
        const { supabase } = await import("@/lib/supabase");
        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) return describeAuthError(error);
        setRecoveryPending(false);
        return { error: null, userId: data.user?.id };
    };

    const signOut = async (): Promise<boolean> => {
        if (!configured) return true;
        const { supabase } = await import("@/lib/supabase");
        trackAuth("sign_out", { user_id: session?.user.id });
        const { error } = await supabase.auth.signOut();
        if (error) return false;
        setRecoveryPending(false);
        return true;
    };

    const deleteAccount = async (): Promise<AuthResult & { appleStillLinked?: boolean }> => {
        const failed = { error: "We could not delete your account. Please try again, or email us." };
        if (!configured || !session) return failed;
        try {
            const { supabase } = await import("@/lib/supabase");
            // Accounts made with Apple: confirm with Apple and end the app's access there first.
            const usesApple = !!session.user.identities?.some((i) => i.provider === "apple");
            let appleStillLinked = usesApple;
            if (usesApple && isIosApp()) {
                const { authorizationCode } = await appleCredential();
                const res = await fetch(apiUrl("/api/apple-revoke"), {
                    method: "POST",
                    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
                    body: JSON.stringify({ code: authorizationCode }),
                }).catch(() => null);
                if (res?.status === 409) return { error: "That is a different Apple account. Please confirm with the one you use here." };
                // An Apple outage must not trap someone in an account: delete, and say what is left to do.
                appleStillLinked = !res?.ok;
            }
            const { error } = await supabase.rpc("mq_delete_account");
            if (error) return failed;
            // The user no longer exists on the server, so only clear this device.
            await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
            clearLocalStudyData();
            setSession(null);
            return { error: null, appleStillLinked };
        } catch (e) {
            if ((e as { code?: string })?.code === "cancelled") return { error: "Your account was not deleted. Please confirm with Apple to delete it." };
            return failed;
        }
    };

    return (
        <Ctx.Provider
            value={{
                user: session?.user ?? null,
                session,
                loading,
                configured,
                recoveryPending,
                signInWithEmail,
                signInWithProvider,
                signUpWithPassword,
                signInWithPassword,
                resendConfirmation,
                sendPasswordReset,
                updatePassword,
                signOut,
                deleteAccount,
            }}
        >
            {children}
        </Ctx.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(Ctx);
    if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
    return ctx;
}
