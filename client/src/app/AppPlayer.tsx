import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronUp, Gauge, ListPlus, Loader2, Moon, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Square, TextSelect, X } from "lucide-react";
import AddSurahSheet from "@/app/AddSurahSheet";
import AppSheet from "@/app/AppSheet";
import SurahDownload from "@/app/SurahDownload";
import { IconButton, quietButton } from "@/app/parts";
import { nowPlayingDetail } from "@/components/MiniPlayer";
import { ReciterPicker } from "@/components/ReciterPicker";
import { usePlayer, type SleepTimer } from "@/contexts/PlayerContext";
import { loadTranslation, loadVerseText, type AppVerse } from "@/lib/app-verses";
import { reciterName } from "@/lib/reciters";
import { SPEEDS, clockText, timingAt, wordAt } from "@/lib/surah-audio";
import { cn } from "@/lib/utils";

export const APP_PLAYER_HEIGHT = "4.75rem";

/** Seconds played and in total. Only follows the audio while `on`. Once a file has ended, Play starts from the beginning, so it reads 0. */
function useClock(audio: HTMLAudioElement | null, on: boolean, every: number) {
    const [clock, setClock] = useState({ at: 0, length: 0, ended: false });
    useEffect(() => {
        if (!audio || !on) return;
        const read = () =>
            setClock((c) => {
                const next = audio.ended ? { at: 0, length: 0, ended: true } : { at: audio.currentTime || 0, length: Number.isFinite(audio.duration) ? audio.duration : 0, ended: false };
                return next.at === c.at && next.length === c.length && next.ended === c.ended ? c : next;
            });
        read();
        const timer = setInterval(read, every);
        return () => clearInterval(timer);
    }, [audio, on, every]);
    return clock;
}

/** The bar above the tabs. Tapping it opens the full player. */
export default function AppPlayer() {
    const { nowPlaying, status, audio, toggle, next, stop, readerBar } = usePlayer();
    const [open, setOpen] = useState(false);
    const hidden = !nowPlaying || (readerBar && nowPlaying.source === "verses");
    const clock = useClock(audio, !hidden && !open, 500);

    const { pathname } = useLocation();
    // A link or a widget opened another screen: don't cover it.
    useEffect(() => setOpen(false), [hidden, pathname]);
    useEffect(() => {
        const show = () => setOpen(true);
        window.addEventListener("mq-open-player", show);
        return () => window.removeEventListener("mq-open-player", show);
    }, []);
    if (hidden || !nowPlaying) return null;

    const { surah, source, ayah } = nowPlaying;
    const part = clock.length ? clock.at / clock.length : 0;
    const bar = nowPlaying.mode === "arabic" && source !== "verses" ? part : ((ayah ?? 1) - 1 + part) / surah.ayahs;
    const body = (
        <>
            <span className="min-w-0 flex-1 text-left">
                <span className="block truncate font-semibold leading-tight">{surah.englishName}</span>
                <span className="block truncate text-[0.85rem] text-[var(--app-muted)]">{source === "verses" ? nowPlayingDetail(nowPlaying) : reciterName(nowPlaying.reciter)}</span>
            </span>
            {source !== "verses" && <ChevronUp aria-hidden className="h-5 w-5 shrink-0 text-[var(--app-muted)]" />}
        </>
    );
    const main = "flex min-h-12 min-w-0 flex-1 items-center gap-2 pl-2";

    return (
        <>
            <div
                role="region"
                aria-label="Now playing"
                className="fixed z-40"
                style={{ left: "env(safe-area-inset-left)", right: "env(safe-area-inset-right)", bottom: "var(--mq-page-bar, 0px)", paddingBottom: "var(--mq-mini-pad, env(safe-area-inset-bottom))" }}
            >
                <div className="mx-auto max-w-xl px-2 pb-2">
                    <div className="overflow-hidden rounded-2xl border border-[var(--app-line)] bg-[var(--app-card)] shadow-lg shadow-black/10">
                        <div aria-hidden className="h-[3px] bg-[var(--app-soft)]">
                            <div className="h-full bg-[var(--app-accent)]" style={{ width: `${Math.min(100, bar * 100)}%` }} />
                        </div>
                        <div className="flex items-center px-1.5 py-1.5">
                            {source === "verses" ? (
                                <Link to={`/quran/${surah.number}/${ayah ?? 1}`} className={main}>{body}</Link>
                            ) : (
                                <button type="button" aria-label={`${surah.englishName}. Open the player`} onClick={() => setOpen(true)} className={main}>{body}</button>
                            )}
                            <PlayButton status={status} onClick={toggle} small />
                            <IconButton icon={SkipForward} label={source === "verses" ? "Next verse" : "Next surah"} onClick={next} />
                            <IconButton icon={X} label="Stop and close" onClick={stop} className="text-[var(--app-muted)]" />
                        </div>
                    </div>
                </div>
            </div>
            <AppSheet open={open && source !== "verses"} onClose={() => setOpen(false)} title={nowPlaying.playlistName === "All surahs" ? "Now playing" : nowPlaying.playlistName} tall>
                <FullPlayer onStop={() => { setOpen(false); stop(); }} />
            </AppSheet>
        </>
    );
}

function PlayButton({ status, onClick, small }: { status: string; onClick: () => void; small?: boolean }) {
    const size = small ? "h-5 w-5" : "h-8 w-8";
    return (
        <button
            type="button"
            aria-label={status === "playing" ? "Pause" : "Play"}
            onClick={onClick}
            className={cn("grid shrink-0 place-items-center rounded-full bg-[var(--app-accent)] text-[var(--app-on-accent)]", small ? "h-11 w-11" : "h-[4.5rem] w-[4.5rem]")}
        >
            {status === "loading" ? <Loader2 className={cn(size, "animate-spin")} /> : status === "playing" ? <Pause className={cn(size, "fill-current")} /> : <Play className={cn(size, "ml-0.5 fill-current")} />}
        </button>
    );
}

type Panel = "speed" | "sleep" | "verses" | null;
const SLEEP_MINUTES = [10, 15, 30, 45, 60];

const sleepText = (sleep: SleepTimer) =>
    sleep === null ? "Sleep" : sleep === "surah" ? "After this surah" : `${Math.max(1, Math.ceil((sleep.at - Date.now()) / 60_000))} min left`;

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" aria-pressed={on} onClick={onClick} className={cn("min-h-11 flex-auto rounded-full px-4 text-[0.95rem] font-semibold", on ? "bg-[var(--app-accent)] text-[var(--app-on-accent)]" : "bg-[var(--app-soft)] text-[var(--app-deep)]")}>
            {children}
        </button>
    );
}

function FullPlayer({ onStop }: { onStop: () => void }) {
    const player = usePlayer();
    const { nowPlaying, status, audio, toggle, next, previous, seek, reciter, setReciter, repeat, cycleRepeat, shuffle, toggleShuffle, speed, setSpeed, sleep, setSleep, range, setRange } = player;
    const [panel, setPanel] = useState<Panel>(null);
    const [drag, setDrag] = useState<number | null>(null);
    const [adding, setAdding] = useState(false);
    const clock = useClock(audio, true, 100);
    const options = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (panel) options.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    }, [panel]);
    if (!nowPlaying) return null;

    const { surah, timings, mode } = nowPlaying;
    const ms = clock.at * 1000;
    const timing = timingAt(timings, ms);
    const ayah = nowPlaying.ayah ?? timing?.ayah ?? (timings.length || clock.ended ? 1 : undefined);
    const at = drag ?? clock.at;
    const tool = "flex min-h-[4.2rem] flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center text-[0.82rem] font-medium leading-tight";
    const tools: [typeof Gauge, string, boolean, () => void, boolean?][] = [
        [Gauge, speed === 1 ? "Speed" : `${speed}x speed`, speed !== 1, () => setPanel(panel === "speed" ? null : "speed"), panel === "speed"],
        [Moon, sleepText(sleep), sleep !== null, () => setPanel(panel === "sleep" ? null : "sleep"), panel === "sleep"],
        [repeat === "one" ? Repeat1 : Repeat, repeat === "one" ? "Repeating surah" : repeat === "all" ? "Repeating all" : "Repeat", repeat !== "off", cycleRepeat],
        ...(timings.length > 1 ? [[TextSelect, range ? (range.from === range.to ? `Verse ${range.from}` : `Verses ${range.from} to ${range.to}`) : "Repeat verses", range !== null, () => setPanel(panel === "verses" ? null : "verses"), panel === "verses"] as [typeof Gauge, string, boolean, () => void, boolean]] : []),
        ...(nowPlaying.source === "playlist" && nowPlaying.total > 1 ? [[Shuffle, shuffle ? "Shuffled" : "Shuffle", shuffle, toggleShuffle] as [typeof Gauge, string, boolean, () => void]] : []),
        [ListPlus, "Add to playlist", false, () => setAdding(true)],
    ];

    return (
        <div className="flex min-h-full flex-col">
            <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                    <h3 className="text-[1.7rem] font-medium leading-tight">{surah.englishName}</h3>
                    <p className="text-[0.95rem] text-[var(--app-muted)]">
                        {ayah ? `Verse ${ayah} of ${surah.ayahs}` : `${surah.ayahs} verses`}
                        {nowPlaying.saved && " · saved on this phone"}
                    </p>
                </div>
                {mode === "arabic" && <SurahDownload reciter={nowPlaying.reciter} surah={surah.number} />}
            </div>

            <VersePanel surah={surah.number} ayah={ayah} word={mode === "arabic" ? wordAt(timing, ms) : -1} opening={timings.length > 0 && !timing} />

            <div className="pt-3">
                <input
                    type="range"
                    min={0}
                    max={Math.max(1, clock.length)}
                    step={1}
                    value={Math.min(at, clock.length || 1)}
                    disabled={!clock.length}
                    aria-label="Position"
                    aria-valuetext={`${clockText(at)} of ${clockText(clock.length)}`}
                    onChange={(e) => {
                        const value = Number(e.target.value);
                        setDrag(value);
                        seek(value);
                    }}
                    onPointerUp={() => setDrag(null)}
                    onKeyUp={() => setDrag(null)}
                    onBlur={() => setDrag(null)}
                    className="app-range block h-11 w-full"
                    style={{ ["--part" as string]: `${clock.length ? (Math.min(at, clock.length) / clock.length) * 100 : 0}%` }}
                />
                <div aria-hidden className="-mt-1 flex justify-between text-[0.82rem] tabular-nums text-[var(--app-muted)]">
                    <span>{clockText(at)}</span>
                    <span>{clock.length ? clockText(clock.length) : ""}</span>
                </div>
            </div>

            <div className="flex items-center justify-center gap-7 py-2">
                <IconButton icon={SkipBack} label="Previous surah" onClick={previous} className="h-14 w-14" />
                <PlayButton status={status} onClick={toggle} />
                <IconButton icon={SkipForward} label="Next surah" onClick={next} className="h-14 w-14" />
            </div>

            <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.6rem),1fr))] gap-1">
                {tools.map(([Icon, label, on, act, expanded], i) => (
                    <button key={i} type="button" onClick={act} aria-expanded={expanded} className={cn(tool, on || expanded ? "bg-[var(--app-soft)] text-[var(--app-accent)]" : "text-[var(--app-soft-ink)]")}>
                        <Icon aria-hidden className="h-[1.35rem] w-[1.35rem]" strokeWidth={1.8} />
                        {label}
                    </button>
                ))}
            </div>

            <div ref={options} className="scroll-mb-4">
            {panel === "speed" && (
                <div role="group" aria-label="Speed" className="flex flex-wrap gap-2 pt-3">
                    {SPEEDS.map((s) => <Chip key={s} on={speed === s} onClick={() => setSpeed(s)}>{s === 1 ? "Normal" : `${s}x`}</Chip>)}
                </div>
            )}
            {panel === "sleep" && (
                <div role="group" aria-label="Stop playing" className="flex flex-wrap gap-2 pt-3">
                    {SLEEP_MINUTES.map((m) => <Chip key={m} on={false} onClick={() => { setSleep({ at: Date.now() + m * 60_000 }); setPanel(null); }}>{m} min</Chip>)}
                    <Chip on={sleep === "surah"} onClick={() => { setSleep("surah"); setPanel(null); }}>After this surah</Chip>
                    {sleep !== null && <Chip on={false} onClick={() => { setSleep(null); setPanel(null); }}>Turn off</Chip>}
                    <p className="w-full text-[0.88rem] text-[var(--app-muted)]">The verse being recited is finished first.</p>
                </div>
            )}
            {panel === "verses" && (
                <VerseRangePicker
                    ayahs={surah.ayahs}
                    start={range ?? { from: ayah ?? 1, to: Math.min(surah.ayahs, (ayah ?? 1) + 2) }}
                    active={range !== null}
                    onSet={(r) => { setRange(r); setPanel(null); }}
                />
            )}

            </div>

            <div className="mt-4 border-t border-[var(--app-line)] pt-3">
                <p className="mb-1 text-[0.9rem] text-[var(--app-muted)]">Reciter</p>
                <ReciterPicker value={reciter} onChange={setReciter} />
            </div>
            <div className="mt-2 flex flex-wrap justify-between">
                <Link to={`/quran/${surah.number}/${ayah ?? 1}`} className={cn(quietButton, "-ml-3")}>Open in the Quran</Link>
                <button type="button" onClick={onStop} className={cn(quietButton, "-mr-3 gap-1.5")}><Square aria-hidden className="h-3.5 w-3.5 fill-current" /> Stop</button>
            </div>
            <AddSurahSheet open={adding} onClose={() => setAdding(false)} surah={surah.number} />
        </div>
    );
}

/** The verse being recited, with the word lit up. Needs a connection; without one only the verse number shows. */
function VersePanel({ surah, ayah, word, opening }: { surah: number; ayah?: number; word: number; opening: boolean }) {
    const [verse, setVerse] = useState<AppVerse | null>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const lit = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!ayah) return;
        let here = true;
        loadVerseText({ surah, ayah }, loadTranslation()).then(
            (v) => here && setVerse(v),
            () => here && setVerse(null),
        );
        scroller.current?.scrollTo({ top: 0 });
        return () => {
            here = false;
        };
    }, [surah, ayah]);

    const shown = verse && verse.surah === surah && verse.ayah === ayah ? verse : null;
    // A long verse scrolls along with the recitation.
    useEffect(() => {
        const [box, el] = [scroller.current, lit.current];
        if (!box || !el) return;
        const [a, b] = [box.getBoundingClientRect(), el.getBoundingClientRect()];
        if (b.bottom > a.bottom - 12 || b.top < a.top) box.scrollTo({ top: box.scrollTop + b.top - a.top - 24, behavior: "smooth" });
    }, [word]);
    const words = useMemo(() => shown?.words.map((w) => w.text) ?? [], [shown]);

    return (
        <div ref={scroller} className="mt-3 h-[max(11rem,30dvh)] shrink-0 overflow-y-auto rounded-[1.4rem] bg-[var(--app-soft)] px-5 py-4 text-center">
            {opening ? (
                <p className="grid h-full place-items-center text-[var(--app-muted)]">The recitation is opening</p>
            ) : shown ? (
                <>
                    <p lang="ar" dir="rtl" className="font-amiri text-[1.75rem] leading-[2.15]">
                        {words.length
                            ? words.map((w, i) => (
                                  <span key={i}>
                                      <span ref={i === word ? lit : undefined} className={cn("rounded-lg px-0.5", i === word && "bg-[var(--app-mark)]")}>{w}</span>{" "}
                                  </span>
                              ))
                            : shown.arabic}
                    </p>
                    <p className="mt-3 text-[1rem] leading-relaxed text-[var(--app-soft-ink)]">{shown.translation}</p>
                </>
            ) : (
                <p className="grid h-full place-items-center text-[1.2rem] text-[var(--app-muted)]">{ayah ? `Verse ${ayah}` : ""}</p>
            )}
        </div>
    );
}

function VerseRangePicker({ ayahs, start, active, onSet }: { ayahs: number; start: { from: number; to: number }; active: boolean; onSet: (range: { from: number; to: number } | null) => void }) {
    const [from, setFrom] = useState(start.from);
    const [to, setTo] = useState(start.to);
    const pick = (label: string, value: number, low: number, change: (n: number) => void) => (
        <label className="min-w-[6.5rem] flex-1 text-[0.9rem] text-[var(--app-muted)]">
            {label}
            <select value={value} onChange={(e) => change(Number(e.target.value))} className="mt-1 block h-12 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-card)] px-3 text-base text-[var(--app-ink)]">
                {Array.from({ length: ayahs - low + 1 }, (_, i) => low + i).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
        </label>
    );
    return (
        <div className="pt-3">
            <div className="flex flex-wrap gap-3">
                {pick("From verse", from, 1, (n) => { setFrom(n); if (to < n) setTo(n); })}
                {pick("To verse", Math.max(to, from), from, setTo)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
                <Chip on onClick={() => onSet({ from, to: Math.max(from, to) })}>Repeat these verses</Chip>
                {active && <Chip on={false} onClick={() => onSet(null)}>Stop repeating</Chip>}
            </div>
        </div>
    );
}
