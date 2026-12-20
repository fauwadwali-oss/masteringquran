import "@/app/app.css";
import { useEffect, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import AppTabs from "@/app/AppTabs";
import { MORE_GROUPS, MORE_ROWS } from "@/app/AppMore";
import { TopBar } from "@/app/parts";
import MiniPlayer, { MINI_PLAYER_HEIGHT } from "@/components/MiniPlayer";
import { usePlayer } from "@/contexts/PlayerContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useThemeBars } from "@/app/useSystemBars";
import { useSideRail } from "@/hooks/useSideRail";
import { sectionFrom } from "@/app/route";

const OWN_HEADER = ["/", "/quran", "/more", "/pace", "/read"];
const TITLES: Record<string, string> = {
    "/playlists": "Listen",
    "/learn-arabic": "Learn",
    "/search": "Search",
    "/account": "Account",
    ...Object.fromEntries([...MORE_GROUPS.flatMap(([, items]) => items), ...MORE_ROWS].map(([, label, to]) => [to, label])),
};
const titleFor = (path: string) => TITLES[path] ?? TITLES[`/${path.split("/")[1]}`] ?? "Mastering Quran";

/** The frame around every screen in the iOS and Android apps. */
export default function AppLayout({ children }: { children: ReactNode }) {
    const { pathname } = useLocation();
    const [params] = useSearchParams();
    const { nowPlaying, readerBar } = usePlayer();
    const rail = useSideRail();
    useThemeBars(useTheme().theme);
    const reading = pathname === "/read" || /^\/quran\/./.test(pathname) || (pathname === "/quran" && sectionFrom(params) !== null);
    const ownHeader = reading || OWN_HEADER.includes(pathname);
    const miniPlayer = nowPlaying && !(readerBar && nowPlaying.source === "verses");

    useEffect(() => {
        document.documentElement.classList.add("mq-app");
        return () => document.documentElement.classList.remove("mq-app");
    }, []);

    return (
        <div className="min-h-screen bg-[var(--app-paper)] text-[var(--app-ink)]">
            {!ownHeader && <TopBar title={titleFor(pathname)} back={pathname !== "/playlists" && pathname !== "/learn-arabic"} />}
            <main>{children}</main>
            {miniPlayer && <div aria-hidden style={{ height: MINI_PLAYER_HEIGHT }} />}
            {!reading && !rail && <div aria-hidden className="h-[calc(3.9rem+env(safe-area-inset-bottom))]" />}
            {!reading && <AppTabs />}
            <MiniPlayer />
        </div>
    );
}
