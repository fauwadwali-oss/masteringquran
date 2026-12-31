import "@/app/app.css";
import { useEffect, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import AppTabs from "@/app/AppTabs";
import { MORE_GROUPS, MORE_ROWS } from "@/app/AppMore";
import { TopBar } from "@/app/parts";
import AppPlayer, { APP_PLAYER_HEIGHT } from "@/app/AppPlayer";
import { usePlayer } from "@/contexts/PlayerContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useThemeBars } from "@/app/useSystemBars";
import { useSideRail } from "@/hooks/useSideRail";
import { sectionFrom } from "@/app/route";
import { useDayWidgets } from "@/app/useDayWidgets";
import { onDownloadProblem, startDownloads } from "@/lib/downloads";
import { toast } from "sonner";

const OWN_HEADER = ["/", "/quran", "/more", "/pace", "/read", "/playlists", "/praying"];
const TITLES: Record<string, string> = {
    "/learn-arabic": "Learn",
    "/search": "Search",
    "/account": "Account",
    "/account/delete": "Delete account",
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
    const praying = pathname === "/praying";
    const miniPlayer = !praying && !!nowPlaying && !(readerBar && nowPlaying.source === "verses");

    useDayWidgets(pathname);

    useEffect(() => {
        onDownloadProblem((message) => toast.error(message));
        void startDownloads();
    }, []);

    useEffect(() => {
        document.documentElement.classList.add("mq-app");
        return () => document.documentElement.classList.remove("mq-app");
    }, []);

    // Pages and messages that stay at the bottom of the screen sit above the mini player.
    useEffect(() => {
        if (!miniPlayer) return;
        const root = document.documentElement.style;
        root.setProperty("--mq-mini", APP_PLAYER_HEIGHT);
        return () => void root.removeProperty("--mq-mini");
    }, [miniPlayer]);

    return (
        <div className="min-h-screen bg-[var(--app-paper)] text-[var(--app-ink)]">
            {!ownHeader && <TopBar title={titleFor(pathname)} back={pathname !== "/learn-arabic"} />}
            <main>{children}</main>
            {miniPlayer && <div aria-hidden style={{ height: APP_PLAYER_HEIGHT }} />}
            {!reading && !praying && !rail && <div aria-hidden className="h-[calc(3.9rem+env(safe-area-inset-bottom))]" />}
            {!reading && !praying && <AppTabs />}
            {!praying && <AppPlayer />}
        </div>
    );
}
