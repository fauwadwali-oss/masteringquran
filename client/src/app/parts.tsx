// Small building blocks shared by the app's screens.
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const primaryButton =
    "flex min-h-[3.1rem] items-center justify-center gap-2 rounded-full bg-[var(--app-accent)] px-6 py-2 text-center text-[1.05rem] font-semibold text-[var(--app-on-accent)] active:opacity-90 disabled:opacity-50";
export const softButton =
    "flex min-h-[3.1rem] items-center justify-center gap-2 rounded-full bg-[var(--app-soft)] px-5 py-2 text-center text-base font-semibold text-[var(--app-deep)] active:opacity-80 disabled:opacity-50";
export const quietButton = "inline-flex min-h-11 items-center justify-center px-3 text-[0.95rem] font-semibold text-[var(--app-accent)]";

export function IconButton({ icon: Icon, label, className, ...rest }: { icon: LucideIcon; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
        <button type="button" aria-label={label} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full", className)} {...rest}>
            <Icon className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} />
        </button>
    );
}

export function IconLink({ icon: Icon, label, to, className }: { icon: LucideIcon; label: string; to: string; className?: string }) {
    return (
        <Link to={to} aria-label={label} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full", className)}>
            <Icon className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} />
        </Link>
    );
}

/** Goes back, or home when this screen was opened directly. */
export function BackButton() {
    const navigate = useNavigate();
    return <IconButton icon={ChevronLeft} label="Back" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/", { replace: true }))} />;
}

/** Sticky bar for screens below the tabs' first level. */
export function TopBar({ title, detail, right, back = true }: { title: ReactNode; detail?: ReactNode; right?: ReactNode; back?: boolean }) {
    return (
        <header data-app-header className="sticky top-0 z-30 bg-[var(--app-paper)] pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex min-h-14 max-w-3xl items-center gap-1 px-2 py-1">
                <div className="w-11 shrink-0">{back && <BackButton />}</div>
                <div className="min-w-0 flex-1 text-center">
                    <h1 className="truncate text-[1.3rem] font-medium leading-tight">{title}</h1>
                    {detail && <div className="text-[0.82rem] leading-snug text-[var(--app-muted)]">{detail}</div>}
                </div>
                <div className="flex w-11 shrink-0 justify-end">{right}</div>
            </div>
        </header>
    );
}

/** Large title for the first screen of a tab. */
export function TabTitle({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
    return (
        <header className="flex items-start gap-3 pb-4 pt-[calc(env(safe-area-inset-top)+1.25rem)]">
            <div className="min-w-0 flex-1">
                <h1 className="text-[2rem] font-normal leading-tight">{title}</h1>
                {detail && <p className="mt-0.5 text-[0.95rem] text-[var(--app-muted)]">{detail}</p>}
            </div>
            {right}
        </header>
    );
}
