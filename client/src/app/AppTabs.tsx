import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { BookOpen, GraduationCap, Headphones, LayoutGrid, SunMedium, type LucideIcon } from "lucide-react";
import { useSideRail } from "@/hooks/useSideRail";
import { cn } from "@/lib/utils";

const TABS: [LucideIcon, string, string][] = [
    [SunMedium, "Today", "/"],
    [BookOpen, "Quran", "/quran"],
    [Headphones, "Listen", "/playlists"],
    [GraduationCap, "Learn", "/learn-arabic"],
    [LayoutGrid, "More", "/more"],
];

const tabFor = (path: string) =>
    path === "/" || path === "/pace" ? "/" : (TABS.slice(1).find(([, , to]) => path === to || path.startsWith(`${to}/`))?.[2] ?? "/more");

/** The five tabs: along the bottom, or down the status column on iPhone Duo. */
export default function AppTabs() {
    const { pathname } = useLocation();
    const rail = useSideRail();
    const bar = useRef<HTMLElement>(null);
    const active = tabFor(pathname);

    // The mini player sits above the tabs.
    useEffect(() => {
        const el = bar.current;
        if (rail || !el) return;
        const root = document.documentElement.style;
        const observer = new ResizeObserver(() => {
            root.setProperty("--mq-page-bar", `${el.offsetHeight}px`);
            root.setProperty("--mq-mini-pad", "0px");
        });
        observer.observe(el);
        return () => {
            observer.disconnect();
            root.removeProperty("--mq-page-bar");
            root.removeProperty("--mq-mini-pad");
        };
    }, [rail]);

    const links = TABS.map(([Icon, label, to]) => (
        <Link
            key={to}
            to={to}
            aria-current={active === to ? "page" : undefined}
            className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[0.78rem]", rail && "h-16 flex-none", active === to ? "font-bold text-[var(--app-accent)]" : "font-medium text-[var(--app-muted)]")}
        >
            <Icon className="h-[1.45rem] w-[1.45rem]" strokeWidth={active === to ? 2.1 : 1.7} />
            {label}
        </Link>
    ));

    if (rail) {
        return (
            <nav aria-label="Main" className="app-tabs pointer-events-none fixed bottom-[env(safe-area-inset-bottom)] right-0 top-[calc(env(safe-area-inset-top)+172px)] z-40 flex w-[env(safe-area-inset-right)] flex-col overflow-y-auto pr-3">
                {/* Centred in the space under the clock and Wi-Fi. Auto margins never push the first tab up into them. */}
                <div className="pointer-events-auto my-auto flex flex-col">{links}</div>
            </nav>
        );
    }
    return (
        <nav
            ref={bar}
            aria-label="Main"
            className="app-tabs fixed inset-x-0 bottom-0 z-40 border-t border-[var(--app-line)] bg-[var(--app-card)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
        >
            <div className="mx-auto flex h-[3.9rem] max-w-xl px-1">{links}</div>
        </nav>
    );
}
