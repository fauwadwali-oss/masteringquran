import { isNativePlatform } from "@/lib/api";

// The iOS and Android apps show their own screens; the website keeps its pages.
// In development, open any page with ?app=1 to see the app's screens in a browser (?app=0 to leave).
function detect(): boolean {
    if (isNativePlatform()) return true;
    if (!import.meta.env.DEV) return false;
    try {
        const asked = new URLSearchParams(window.location.search).get("app");
        if (asked) sessionStorage.setItem("app-preview", asked);
        return sessionStorage.getItem("app-preview") === "1";
    } catch {
        return false;
    }
}

export const isAppShell: boolean = typeof window !== "undefined" && detect();
