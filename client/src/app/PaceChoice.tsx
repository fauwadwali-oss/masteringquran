import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { useScreenBars } from "@/app/useSystemBars";
import { primaryButton } from "@/app/parts";
import { useSittings } from "@/app/useSittings";
import { PRAYER_LABELS } from "@/lib/prayer";
import { PACES, SITTING_PRAYERS, finishEstimate, loadReadingPlace, type Pace, type SittingPrayer, type VerseRef } from "@/lib/sittings";
import { getSurah } from "@/lib/surah-list";
import { skyFor } from "@/lib/sky";
import { cn } from "@/lib/utils";

const START: VerseRef = { surah: 1, ayah: 1 };
const PACE_LABELS: Record<string, string> = { verses: "A few verses", "1": "1 page", "2": "2 pages", "4": "4 pages" };

/** "18 April", with the year when it is far off. */
export function finishText(date: Date, now = new Date()) {
    const far = date.getTime() - now.getTime() > 330 * 86_400_000;
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(far ? { year: "numeric" } : {}) });
}

/** How much to read after each prayer. Shown the first time the app opens, and from "Change pace". */
export default function PaceChoice() {
    const navigate = useNavigate();
    const { plan, setPlan } = useSittings();
    const [left] = useState(() => {
        const at = loadReadingPlace();
        return at && !(at.surah === 1 && at.ayah === 1) ? at : null;
    });
    const [pace, setPace] = useState<Pace>(plan?.pace ?? 1);
    const [prayers, setPrayers] = useState<SittingPrayer[]>(plan?.prayers ?? [...SITTING_PRAYERS]);
    const [from, setFrom] = useState<"keep" | "left" | "start">(plan ? "keep" : left ? "left" : "start");

    const starts: ["keep" | "left" | "start", string, VerseRef][] = [];
    if (plan) starts.push(["keep", "Keep my place", plan.next]);
    if (left) starts.push(["left", "Where I last read", left]);
    starts.push(["start", "The beginning", START]);
    const next = starts.find(([id]) => id === from)?.[2] ?? START;

    const toggle = (p: SittingPrayer) =>
        setPrayers((now) => {
            const on = now.includes(p) ? now.filter((x) => x !== p) : [...now, p];
            return on.length ? SITTING_PRAYERS.filter((x) => on.includes(x)) : now;
        });

    const save = () => {
        setPlan({ pace, prayers, next, done: plan?.done ?? [], ...(plan?.day ? { day: plan.day } : {}), ...(from === "keep" && pace === plan?.pace && plan.at ? { at: plan.at } : {}) });
        navigate("/", { replace: true });
        // On the first open this screen already sits at "/", so nothing else moves the page back up.
        window.scrollTo({ top: 0, behavior: "instant" });
    };
    useScreenBars("dark");
    const skip = () => {
        try {
            localStorage.setItem("mq-pace-skipped", "1");
        } catch {
            /* storage blocked */
        }
        navigate("/quran");
    };

    return (
        <div className="relative min-h-screen">
            <div aria-hidden className="absolute inset-x-0 top-0 h-[calc(13.5rem+env(safe-area-inset-top))] overflow-hidden" style={{ background: skyFor(-4, true).background }}>
                <svg viewBox="0 0 390 24" preserveAspectRatio="none" className="absolute bottom-0 h-6 w-full">
                    <path d="M0 14C90 2 300 2 390 14V24H0z" fill="var(--app-paper)" />
                </svg>
            </div>
            <div className="relative mx-auto max-w-xl px-5 pb-6 pt-[env(safe-area-inset-top)]">
                <h1 className="flex h-[12.5rem] items-center text-[clamp(1.7rem,8.6vw,2.2rem)] font-normal leading-[1.12] text-white">How much would you like after each prayer?</h1>

                <div role="radiogroup" aria-label="Amount after each prayer" className="space-y-2.5 pt-4">
                    {PACES.map((p) => {
                        const on = p === pace;
                        const end = finishEstimate(p, prayers.length, next);
                        return (
                            <button
                                key={p}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => setPace(p)}
                                className={cn("flex min-h-[4.1rem] w-full items-center gap-3 rounded-[1.15rem] border bg-[var(--app-card)] px-4 py-2 text-left", on ? "border-[var(--app-accent)] ring-1 ring-[var(--app-accent)]" : "border-[var(--app-line)]")}
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[1.1rem] font-semibold">{PACE_LABELS[String(p)]}</span>
                                    <span className="block text-[0.9rem] text-[var(--app-muted)]">{end ? `Finish the Quran by ${finishText(end.date)}` : "Go gently, with no finish date"}</span>
                                </span>
                                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", on ? "bg-[var(--app-accent)] text-[var(--app-on-accent)]" : "border-2 border-[var(--app-muted)]")}>{on && <Check className="h-4 w-4" />}</span>
                            </button>
                        );
                    })}
                </div>

                <h2 id="read-after" className="app-ui mb-2 mt-5 text-base font-semibold">Read after</h2>
                <div role="group" aria-labelledby="read-after" className="flex flex-wrap gap-1.5">
                    {SITTING_PRAYERS.map((p) => (
                        <button
                            key={p}
                            type="button"
                            aria-pressed={prayers.includes(p)}
                            onClick={() => toggle(p)}
                            className={cn("min-h-11 flex-1 rounded-xl border px-2 text-[0.85rem] font-semibold", prayers.includes(p) ? "border-[var(--app-deep)] bg-[var(--app-deep)] text-[var(--app-card)]" : "border-[var(--app-line)] text-[var(--app-muted)]")}
                        >
                            {PRAYER_LABELS[p]}
                        </button>
                    ))}
                </div>

                {starts.length > 1 && (
                    <>
                        <h2 className="app-ui mb-1 mt-5 text-base font-semibold">Start from</h2>
                        <div role="radiogroup" aria-label="Start from">
                            {starts.map(([id, label, verse]) => (
                                <button key={id} type="button" role="radio" aria-checked={from === id} onClick={() => setFrom(id)} className="flex min-h-12 w-full items-center gap-3 border-b border-[var(--app-line)] py-1.5 text-left last:border-0">
                                    <span className="min-w-0 flex-1">
                                        {label} <span className="text-[0.9rem] text-[var(--app-muted)]">{getSurah(verse.surah)?.englishName}, {verse.ayah}</span>
                                    </span>
                                    {from === id && <Check className="h-5 w-5 text-[var(--app-accent)]" />}
                                </button>
                            ))}
                        </div>
                    </>
                )}

                <p className="mt-4 text-[0.9rem] text-[var(--app-muted)]">Miss one and your place simply waits for you.</p>
                <button type="button" onClick={save} className={cn(primaryButton, "mt-5 w-full")}>{plan ? "Save" : "Start"}</button>
                <button type="button" onClick={plan ? () => navigate(-1) : skip} className="mt-1 min-h-11 w-full text-[0.95rem] font-semibold">{plan ? "Cancel" : "Just let me read"}</button>
            </div>
        </div>
    );
}
