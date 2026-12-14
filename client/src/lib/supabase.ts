import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "./supabase-config";

// Single Supabase client for Mastering Quran.
// The project is used only by Mastering Quran (nusratwaliventures.com signs in elsewhere).
// Tables are prefixed mq_.
// Future iOS/Android/React Native apps should use the same URL + anon key + RLS.

if (!SUPABASE_ANON_KEY) {
    console.warn(
        "VITE_SUPABASE_ANON_KEY not set. Auth and personalization features are disabled until it's added to the Cloudflare Pages env vars.",
    );
}

// Same key supabase-js picks by default, named here so sign-in code can find the PKCE verifier.
// Changing it would sign everyone out.
export const AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;

// PKCE: email links and Google on the web come back with a one-time code that only works with
// the secret this browser or app kept when the link was asked for. Sessions are never taken
// from the URL by the library; AuthContext completes each link itself (code or token_hash),
// so a link carrying raw access/refresh tokens can't sign anyone in.
export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        flowType: "pkce",
        storageKey: AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
    },
});

export { isSupabaseConfigured };
