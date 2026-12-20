// Links from the home-screen widgets: masteringquran://open/quran/2/255 and masteringquran://open/continue.
import { isAppShell } from "@/lib/app-shell";
import { getSurah } from "@/lib/surah-list";

/** Where the app's own screens continue. Reads storage directly: the website's main script loads this file. */
function continuePath(): string {
    try {
        if (localStorage.getItem("mq-sitting-plan")) return "/read";
        const at = JSON.parse(localStorage.getItem("mq-reading-place") ?? "null");
        const info = getSurah(Number(at?.surah));
        if (info && at.ayah >= 1 && at.ayah <= info.ayahs) return `/quran/${info.number}/${at.ayah}`;
        const last = Number(localStorage.getItem("lastViewedSurah"));
        return `/quran/${getSurah(last) ? last : 1}`;
    } catch {
        return "/quran/1";
    }
}

const PAGES: Record<string, string> = {
    today: "/",
    "prayer-times": "/prayer-times",
    listen: "/playlists",
    praying: "/praying",
    "praying-setup": "/praying?setup=1",
};

/** The in-app path for a widget link, or null when the link is anything else. */
export function appShortcutPath(url: string): string | null {
    const page = /^masteringquran:\/\/open\/([a-z-]+)\/?$/.exec(url)?.[1] ?? "";
    if (isAppShell && Object.hasOwn(PAGES, page)) return PAGES[page];
    if (/^masteringquran:\/\/open\/continue\/?$/.test(url)) {
        if (isAppShell) return continuePath();
        let last = 1;
        try {
            last = Number(localStorage.getItem("lastViewedSurah"));
        } catch { /* Storage is blocked: start at the beginning. */ }
        return `/quran/${getSurah(last) ? last : 1}`;
    }
    const verse = /^masteringquran:\/\/open\/quran\/(\d{1,3})\/(\d{1,3})\/?$/.exec(url);
    if (!verse) return null;
    const [surah, ayah] = [Number(verse[1]), Number(verse[2])];
    const info = getSurah(surah);
    return info && ayah >= 1 && ayah <= info.ayahs ? `/quran/${surah}/${ayah}` : null;
}
