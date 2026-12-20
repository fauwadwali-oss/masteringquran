import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { finishText } from "@/app/PaceChoice";
import { quietButton, softButton } from "@/app/parts";
import { PRAYER_LABELS } from "@/lib/prayer";
import { currentPortion, finishEstimate, followingPortion, pageOf, portionTitle, type SittingPlan, type SittingPrayer } from "@/lib/sittings";
import { cn } from "@/lib/utils";

const PAGES = 604;

interface DayCardProps {
    plan: SittingPlan | null;
    done: SittingPrayer[];
    open: SittingPrayer | null;
    upcoming: SittingPrayer | null;
    now: Date;
}

/** Today's portions and the place in the Quran. A portion not read is never marked as missed. */
export default function DayCard({ plan, done, open, upcoming, now }: DayCardProps) {
    const card = "rounded-[1.4rem] border border-[var(--app-line)] px-5 py-[1.1rem]";
    if (!plan) {
        return (
            <section className={card}>
                <h2 className="text-[1.35rem] font-medium leading-tight">A little after each prayer</h2>
                <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">Choose how much you would like to read, and your portion will be ready each time.</p>
                <Link to="/pace" className={cn(softButton, "mt-4")}>Choose a daily pace</Link>
            </section>
        );
    }

    // The card above already shows the portion to read now, so this one shows what follows it.
    const focus = open ?? upcoming;
    const later = focus ? plan.prayers.filter((p) => !done.includes(p) && plan.prayers.indexOf(p) > plan.prayers.indexOf(focus))[0] : undefined;
    const page = pageOf(currentPortion(plan).from);
    const end = finishEstimate(plan.pace, plan.prayers.length, plan.next, now);

    return (
        <section aria-labelledby="day-card" className={card}>
            <div className="flex items-center justify-between gap-3">
                <h2 id="day-card" className="text-[1.35rem] font-medium leading-tight">Today’s reading</h2>
                <Link to="/pace" className={cn(quietButton, "-my-2 -mr-3")}>Change pace</Link>
            </div>

            <ol className="-mx-3 mt-3 flex">
                {plan.prayers.map((p) => {
                    const read = done.includes(p);
                    return (
                        <li key={p} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-[0.82rem]">
                            <span
                                className={cn(
                                    "grid h-9 w-9 place-items-center rounded-full border-2",
                                    read ? "border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-on-accent)]" : p === focus ? "border-[var(--app-accent)]" : "border-[var(--app-line)]",
                                )}
                            >
                                {read ? <Check aria-hidden className="h-5 w-5" strokeWidth={2.4} /> : p === focus && <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-[var(--app-accent)]" />}
                            </span>
                            <span className={p === focus ? "font-bold" : "text-[var(--app-muted)]"}>
                                {PRAYER_LABELS[p]}
                                <span className="sr-only">{read ? ", read" : p === open ? ", ready now" : p === focus ? ", next" : ""}</span>
                            </span>
                        </li>
                    );
                })}
            </ol>

            {later && (
                <p className="mt-4 text-[0.95rem] leading-snug">
                    <span className="text-[var(--app-muted)]">Then, after {PRAYER_LABELS[later]}: </span>
                    {portionTitle(followingPortion(plan))}
                </p>
            )}

            <div className="mt-4">
                <div role="progressbar" aria-label="Place in the Quran" aria-valuemin={1} aria-valuemax={PAGES} aria-valuenow={page} aria-valuetext={`Page ${page} of ${PAGES}`} className="h-1.5 overflow-hidden rounded-full bg-[var(--app-soft)]">
                    <div className="h-full min-w-1.5 rounded-full bg-[var(--app-accent)]" style={{ width: `${(page / PAGES) * 100}%` }} />
                </div>
                <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[0.85rem] text-[var(--app-muted)]">
                    <span>Page {page} of {PAGES}</span>
                    {end && <span>Finish around {finishText(end.date)}</span>}
                </p>
            </div>
        </section>
    );
}
