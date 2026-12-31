import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ALargeSmall, BookText, Bookmark, BookmarkCheck, LayoutGrid, LocateFixed, Pause, Play, Search, SkipBack, SkipForward, X } from "lucide-react";
import PortionDone from "@/app/PortionDone";
import ReadingOptions from "@/app/ReadingOptions";
import VerseText, { SurahOpening, stopWord, verseDomId } from "@/app/VerseText";
import VerseTools from "@/app/VerseTools";
import { IconButton, IconLink, TopBar, primaryButton, softButton } from "@/app/parts";
import { useAppBookmarks } from "@/app/useAppBookmarks";
import { ARABIC_SIZES, useReadingChoices } from "@/app/useReadingChoices";
import { useSittings } from "@/app/useSittings";
import { usePlayer } from "@/contexts/PlayerContext";
import { useFollowRecitation } from "@/hooks/useFollowRecitation";
import { SECTION_LABEL, SECTION_LIMIT, keepPortionsReady, loadPortion, loadSection, type AppVerse, type Section } from "@/lib/app-verses";
import { PRAYER_LABELS } from "@/lib/prayer";
import { currentPortion, finishSitting, loadPlan, pageOf, portionTitle, reachVerse, saveReadingPlace, type Portion, type SittingPrayer, type VerseRef } from "@/lib/sittings";
import { getSurah } from "@/lib/surah-list";
import { closedJustNow } from "@/hooks/useBackToClose";
import { cn } from "@/lib/utils";

interface AppReaderProps {
    /** Null reads today's portion. */
    section: Section | null;
    target?: VerseRef | null;
}

const sameVerse = (a: VerseRef | null | undefined, b: VerseRef | null | undefined) => Boolean(a && b && a.surah === b.surah && a.ayah === b.ayah);
const sectionPath = (s: Section) => (s.kind === "surah" ? `/quran/${s.number}` : `/quran?${s.kind}=${s.number}`);
const headerBottom = () => document.querySelector("[data-app-header]")?.getBoundingClientRect().bottom ?? 0;

export default function AppReader({ section, target }: AppReaderProps) {
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const { plan, setPlan, dayKey, open, upcoming } = useSittings();
    const choices = useReadingChoices();
    const { translation, second, size, tajweed } = choices;
    const { isBookmarked, toggleBookmark } = useAppBookmarks();
    const player = usePlayer();
    const { reciter, setReaderBar } = player;

    const inPortion = section === null;
    const [portion, setPortion] = useState<Portion | null>(() => (inPortion && plan ? currentPortion(plan) : null));
    // The prayer this reading belongs to, with its day: a reader left open past Fajr must not mark the new day.
    const sitting = useRef<{ prayer: SittingPrayer | null; day: string }>({ prayer: open, day: dayKey });
    const finishing = useRef(false);
    const [finished, setFinished] = useState<{ portion: Portion; prayer: SittingPrayer | null } | null>(null);

    const [verses, setVerses] = useState<AppVerse[]>([]);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [current, setCurrent] = useState<VerseRef | null>(null);
    const [word, setWord] = useState<{ surah: number; ayah: number; index: number } | null>(null);
    const [tools, setTools] = useState<{ verse: AppVerse; start: "tools" | "tafsir" } | null>(null);
    const [optionsOpen, setOptionsOpen] = useState(false);
    const bar = useRef<HTMLDivElement>(null);
    const [barHeight, setBarHeight] = useState(96);

    // The verse to open at, kept while the text reloads for a new translation.
    const keepAt = useRef<VerseRef | null>(target ?? (inPortion ? (plan?.at ?? null) : null));
    const touched = useRef(false);
    const currentRef = useRef<VerseRef | null>(null);
    currentRef.current = current;

    const kind = section?.kind;
    const number = section?.number;
    const targetKey = target ? `${target.surah}:${target.ayah}` : "";
    const portionKey = portion ? `${portion.from.surah}:${portion.from.ayah}-${portion.to.surah}:${portion.to.ayah}` : "";

    // ---- loading ----
    useEffect(() => {
        let active = true;
        setFailed(false);
        const options = { reciter, translation, second };
        const request = kind && number ? loadSection({ kind, number }, options) : portion ? loadPortion(portion, options) : null;
        if (!request) return;
        request
            .then((loaded) => {
                if (!active) return;
                setVerses(loaded);
                const latest = loadPlan();
                if (latest) void keepPortionsReady(latest, options).catch(() => undefined);
            })
            .catch(() => active && setFailed(true));
        return () => {
            active = false;
        };
    }, [kind, number, portionKey, reciter, translation, second, attempt]);

    // A new place in the Quran starts again from its own target.
    const opened = `${kind ?? "portion"}:${number ?? portionKey}`;
    const lastOpened = useRef(opened);
    if (lastOpened.current !== opened) {
        lastOpened.current = opened;
        keepAt.current = target ?? null;
        touched.current = false;
    }
    // A link to another verse of the section already open (a deep link, for example).
    const lastTarget = useRef(targetKey);
    if (lastTarget.current !== targetKey) {
        lastTarget.current = targetKey;
        if (target) {
            keepAt.current = target;
            touched.current = false;
        }
    }
    const shown = useRef("");
    useEffect(() => {
        if (shown.current && shown.current !== opened) {
            setVerses([]);
            setCurrent(null);
        }
        shown.current = opened;
    }, [opened]);

    // ---- the place ----
    const scrollToVerse = useCallback((v: VerseRef) => {
        const el = document.getElementById(verseDomId(v.surah, v.ayah));
        if (el) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - headerBottom() - 4, behavior: "instant" });
    }, []);

    useLayoutEffect(() => {
        if (!verses.length) return;
        const at = verses.find((v) => sameVerse(v, keepAt.current)) ?? verses[0];
        setCurrent({ surah: at.surah, ayah: at.ayah });
        const first = at === verses[0];
        const place = () => (first ? window.scrollTo({ top: 0, behavior: "instant" }) : scrollToVerse(at));
        place();
        let active = true;
        const before = touched.current;
        // The router resets scrolling after this, and the Arabic font can change heights when it arrives.
        const frame = requestAnimationFrame(place);
        void document.fonts?.ready.then(() => active && touched.current === before && place());
        return () => {
            active = false;
            cancelAnimationFrame(frame);
        };
    }, [verses, scrollToVerse]);

    useEffect(() => {
        if (!targetKey || !verses.length || touched.current) return;
        const [s, a] = targetKey.split(":").map(Number);
        keepAt.current = { surah: s, ayah: a };
        if (!sameVerse(currentRef.current, keepAt.current) && verses.some((v) => sameVerse(v, keepAt.current))) {
            setCurrent(keepAt.current);
            scrollToVerse(keepAt.current);
            // The router scrolls to the top after this.
            const at = keepAt.current;
            const frame = requestAnimationFrame(() => scrollToVerse(at));
            return () => cancelAnimationFrame(frame);
        }
    }, [targetKey, verses, scrollToVerse]);

    const playing = player.nowPlaying?.source === "verses" && player.nowPlaying.ayah ? { surah: player.nowPlaying.surah.number, ayah: player.nowPlaying.ayah } : null;
    const recited = playing && verses.some((v) => sameVerse(v, playing)) ? playing : null;
    const recitedId = recited ? verseDomId(recited.surah, recited.ayah) : null;
    const reciting = recited !== null && player.status !== "paused" && player.status !== "idle";
    const follow = useFollowRecitation(recitedId, verses, bar, null);

    // The verse nearest the top of the reading area is the current one.
    useEffect(() => {
        if (!verses.length) return;
        let frame = 0;
        const find = () => {
            frame = 0;
            if (!touched.current || reciting || document.body.hasAttribute("data-scroll-locked")) return;
            const line = headerBottom() + (window.innerHeight - headerBottom()) * 0.3;
            let low = 0;
            let high = verses.length - 1;
            while (low < high) {
                const mid = Math.ceil((low + high) / 2);
                const box = document.getElementById(verseDomId(verses[mid].surah, verses[mid].ayah))?.getBoundingClientRect();
                if (box && box.top <= line) low = mid;
                else high = mid - 1;
            }
            const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
            const v = verses[atEnd ? verses.length - 1 : low];
            setCurrent((now) => (sameVerse(now, v) ? now : { surah: v.surah, ayah: v.ayah }));
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(find);
        };
        const onTouch = () => (touched.current = true);
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("touchmove", onTouch, { passive: true });
        window.addEventListener("wheel", onTouch, { passive: true });
        window.addEventListener("keydown", onTouch);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("touchmove", onTouch);
            window.removeEventListener("wheel", onTouch);
            window.removeEventListener("keydown", onTouch);
        };
    }, [verses, reciting]);

    useEffect(() => {
        if (!recited) return;
        touched.current = true;
        setCurrent(recited);
    }, [recitedId]);

    // Save the place shortly after it settles, and at once when leaving.
    const finishedRef = useRef(false);
    finishedRef.current = finished !== null;
    const saveNow = useCallback(() => {
        const v = currentRef.current;
        if (!v) return;
        keepAt.current = v;
        if (!touched.current) return;
        saveReadingPlace(v);
        const latest = inPortion && !finishedRef.current ? loadPlan() : null;
        if (latest) {
            const moved = reachVerse(latest, v);
            if (moved !== latest && !sameVerse(latest.at, v)) setPlan(moved);
        }
    }, [inPortion, setPlan]);
    useEffect(() => {
        const timer = setTimeout(saveNow, 500);
        return () => clearTimeout(timer);
    }, [current, saveNow]);
    useEffect(() => {
        const onHide = () => document.hidden && saveNow();
        window.addEventListener("pagehide", saveNow);
        document.addEventListener("visibilitychange", onHide);
        return () => {
            window.removeEventListener("pagehide", saveNow);
            document.removeEventListener("visibilitychange", onHide);
            saveNow();
            stopWord();
        };
    }, [saveNow]);

    // ---- the bar at the bottom ----
    const hasBar = !finished;
    // Verses playing from somewhere else keep the mini player, so they can always be stopped.
    const ownsPlayer = hasBar && recited !== null;
    useEffect(() => {
        if (!ownsPlayer) return;
        setReaderBar(true);
        return () => setReaderBar(false);
    }, [ownsPlayer, setReaderBar]);
    useEffect(() => {
        const el = bar.current;
        if (!el) return;
        const root = document.documentElement.style;
        const observer = new ResizeObserver(() => {
            setBarHeight(el.offsetHeight);
            root.setProperty("--mq-page-bar", `${el.offsetHeight}px`);
            root.setProperty("--mq-mini-pad", "0px");
        });
        observer.observe(el);
        return () => {
            observer.disconnect();
            root.removeProperty("--mq-page-bar");
            root.removeProperty("--mq-mini-pad");
        };
    }, [hasBar]);

    // ---- listening ----
    const playFrom = useCallback(
        (v: VerseRef) => {
            const list = verses.flatMap((x) => (x.audio ? [{ surah: x.surah, ayah: x.ayah, url: x.audio }] : []));
            const index = list.findIndex((x) => sameVerse(x, v));
            if (index < 0) return;
            stopWord();
            touched.current = true;
            follow.startFollow(sameVerse(recited, v));
            player.playVerses(list, index);
        },
        [verses, player, follow, recitedId],
    );
    const listenAsked = params.get("listen") === "1";
    useEffect(() => {
        if (!listenAsked || !verses.length) return;
        setParams({}, { replace: true });
        playFrom(keepAt.current ?? verses[0]);
    }, [listenAsked, verses]);

    const selectVerse = useCallback((v: AppVerse) => {
        if (closedJustNow()) return;
        touched.current = true;
        setCurrent({ surah: v.surah, ayah: v.ayah });
    }, []);
    const tapWord = useCallback((v: AppVerse, index: number) => {
        if (closedJustNow()) return;
        touched.current = true;
        setCurrent({ surah: v.surah, ayah: v.ayah });
        setWord(index < 0 ? null : { surah: v.surah, ayah: v.ayah, index });
    }, []);

    if (inPortion && !plan) return <Navigate to="/pace" replace />;

    const index = Math.max(0, verses.findIndex((v) => sameVerse(v, current)));
    const currentVerse = verses[index];
    const saved = Boolean(currentVerse && isBookmarked(currentVerse));

    const finish = () => {
        const latest = loadPlan();
        // A second tap must not finish the next portion too.
        if (!latest || !portion || finishing.current) return;
        finishing.current = true;
        if (recited) player.stop();
        const { plan: moved, prayer } = finishSitting(latest, sitting.current, { day: dayKey, prayer: open });
        touched.current = false;
        // The next portion's first verse is where reading continues from anywhere in the app.
        saveReadingPlace(moved.next);
        setPlan(moved);
        setFinished({ portion, prayer });
        window.scrollTo({ top: 0, behavior: "instant" });
        void keepPortionsReady(moved, { reciter, translation, second }).catch(() => undefined);
    };
    const keepReading = () => {
        const latest = loadPlan();
        if (!latest) return;
        sitting.current = { prayer: open, day: dayKey };
        finishing.current = false;
        keepAt.current = null;
        setFinished(null);
        setPortion(currentPortion(latest));
    };

    const toolSheet = (
        <VerseTools
            verse={tools?.verse ?? null}
            start={tools?.start}
            onClose={() => setTools(null)}
            onPlay={playFrom}
            bookmarked={Boolean(tools && isBookmarked(tools.verse))}
            onBookmark={toggleBookmark}
            translationId={translation}
        />
    );

    if (finished && plan) {
        return (
            <>
                <PortionDone
                    portion={finished.portion}
                    verses={verses}
                    prayer={finished.prayer}
                    next={currentPortion(plan)}
                    nextPrayer={open ?? upcoming}
                    isBookmarked={isBookmarked}
                    onBookmark={toggleBookmark}
                    onTafsir={(verse) => setTools({ verse, start: "tafsir" })}
                    onKeepReading={keepReading}
                />
                {toolSheet}
            </>
        );
    }

    const at = currentVerse ?? current ?? portion?.from ?? target ?? (section?.kind === "surah" ? { surah: section.number, ayah: 1 } : null);
    const title = at ? getSurah(at.surah)?.englishName : section ? `${SECTION_LABEL[section.kind]} ${section.number}` : "";
    const detail = !at
        ? ""
        : section
          ? section.kind === "surah"
              ? `Verse ${at.ayah} of ${getSurah(at.surah)?.ayahs}`
              : section.kind === "page"
                ? `Page ${section.number}`
                : `${SECTION_LABEL[section.kind]} ${section.number} · page ${pageOf(at)}`
          : `${sitting.current.prayer ? `A little after ${PRAYER_LABELS[sitting.current.prayer]}` : "Your reading"} · page ${pageOf(at)}`;

    const tool = "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-center text-[clamp(0.62rem,3.1vw,0.8rem)] font-semibold leading-tight disabled:opacity-40";
    const playingHere = Boolean(recited);

    return (
        <div className="min-h-screen bg-[var(--app-paper)]">
            <TopBar title={title} detail={detail} right={<IconLink icon={Search} label="Search" to="/search" />} />

            <div className="mx-auto max-w-2xl" style={{ paddingBottom: barHeight + (recited ? 80 : 24) }} /* room for "Back to verse" below the last button */>
                {failed && !verses.length ? (
                    <div className="px-6 py-20 text-center">
                        <p className="text-lg">These verses could not be loaded.</p>
                        <p className="mt-1 text-[var(--app-muted)]">Check your connection, then try again.</p>
                        <button type="button" onClick={() => setAttempt((n) => n + 1)} className={cn(primaryButton, "mx-auto mt-5")}>Try again</button>
                    </div>
                ) : !verses.length ? (
                    <div role="status" aria-label="Loading verses" className="animate-pulse space-y-4 px-6 pt-8">
                        {[90, 75, 60, 95, 80, 50].map((w, i) => (
                            <div key={i} className={cn("h-7 rounded-lg bg-[var(--app-soft)]", i < 3 && "ml-auto")} style={{ width: `${w}%` }} />
                        ))}
                    </div>
                ) : (
                    <>
                        {failed && (
                            <div role="alert" className="mx-5 mt-3 rounded-2xl bg-[var(--app-soft)] px-4 py-2 text-[0.95rem]">
                                Your change needs a connection, so the earlier version is still shown.
                                <button type="button" onClick={() => setAttempt((n) => n + 1)} className="ml-2 min-h-11 font-semibold text-[var(--app-accent)]">Try again</button>
                            </div>
                        )}
                        {verses.map((v) => (
                            <div key={`${v.surah}:${v.ayah}`}>
                                {v.ayah === 1 && <SurahOpening surah={v.surah} />}
                                <VerseText
                                    verse={v}
                                    arabicRem={ARABIC_SIZES[size]}
                                    tajweed={tajweed}
                                    translation={translation}
                                    second={second}
                                    current={sameVerse(v, current)}
                                    word={word && sameVerse(v, word) ? word.index : -1}
                                    onWord={tapWord}
                                    onSelect={selectVerse}
                                />
                            </div>
                        ))}
                        {portion && (
                            <div className="px-5 pt-6 text-center">
                                <p className="text-[var(--app-muted)]">That is the end of {portionTitle(portion)}</p>
                                <button type="button" onClick={finish} className={cn(primaryButton, "mt-4 w-full")}>Finished</button>
                            </div>
                        )}
                        {section && (
                            <nav aria-label="More of the Quran" className="flex gap-3 px-5 pt-6">
                                {[-1, 1].map((step) => {
                                    const n = section.number + step;
                                    if (n < 1 || n > SECTION_LIMIT[section.kind]) return <span key={step} className="flex-1" />;
                                    return (
                                        <Link key={step} replace to={sectionPath({ ...section, number: n })} className={cn(softButton, "min-w-0 flex-1 flex-col !gap-0")}>
                                            <span className="text-[0.8rem] font-medium text-[var(--app-muted)]">{step < 0 ? "Previous" : "Next"}</span>
                                            {section.kind === "surah" ? getSurah(n)?.englishName : `${SECTION_LABEL[section.kind]} ${n}`}
                                        </Link>
                                    );
                                })}
                            </nav>
                        )}
                    </>
                )}
            </div>

            <div ref={bar} className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--app-line)] bg-[var(--app-card)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
                {follow.away && recited && (
                    <button type="button" onClick={follow.returnToVerse} className="absolute -top-14 left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-[var(--app-deep)] px-5 text-[0.95rem] font-semibold text-[var(--app-card)] shadow-lg">
                        <LocateFixed className="h-4 w-4" /> Back to verse {recited.ayah}
                    </button>
                )}
                <div className="mx-auto max-w-2xl px-2">
                    {verses.length > 0 && (
                        <div role="img" aria-label={`Verse ${index + 1} of ${verses.length}`} className="flex gap-1 px-3 pt-2.5">
                            {verses.length <= 20 ? (
                                verses.map((v, i) => <span key={i} className={cn("h-1 flex-1 rounded-full", i <= index ? "bg-[var(--app-accent)]" : "bg-[var(--app-line)]")} />)
                            ) : (
                                <span className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--app-line)]">
                                    <span className="block h-full rounded-full bg-[var(--app-accent)]" style={{ width: `${((index + 1) / verses.length) * 100}%` }} />
                                </span>
                            )}
                        </div>
                    )}
                    {recited && (
                        <div className="flex items-center justify-center gap-2 pt-1">
                            <IconButton icon={SkipBack} label="Previous verse" onClick={player.previous} />
                            <span className="min-w-24 text-center text-[0.95rem] font-semibold">Verse {recited.ayah}</span>
                            <IconButton icon={SkipForward} label="Next verse" onClick={player.next} />
                            <IconButton icon={X} label="Stop recitation" onClick={player.stop} />
                        </div>
                    )}
                    <div className="flex text-[var(--app-deep)]">
                        <button type="button" disabled={!currentVerse?.audio && !playingHere} className={tool} onClick={() => (playingHere ? player.toggle() : currentVerse && playFrom(currentVerse))}>
                            {reciting ? <Pause className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} /> : <Play className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} />}
                            {reciting ? "Pause" : "Listen"}
                        </button>
                        <button type="button" disabled={!currentVerse} className={tool} onClick={() => setTools({ verse: currentVerse, start: "tafsir" })}>
                            <BookText className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} /> Tafsir
                        </button>
                        <button type="button" disabled={!currentVerse} aria-pressed={saved} className={tool} onClick={() => void toggleBookmark(currentVerse)}>
                            {saved ? <BookmarkCheck className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} /> : <Bookmark className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} />}
                            {saved ? "Saved" : "Bookmark"}
                        </button>
                        <button type="button" className={tool} onClick={() => setOptionsOpen(true)}>
                            <ALargeSmall className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} /> Text
                        </button>
                        <button type="button" disabled={!currentVerse} className={tool} onClick={() => setTools({ verse: currentVerse, start: "tools" })}>
                            <LayoutGrid className="h-[1.4rem] w-[1.4rem]" strokeWidth={1.8} /> All tools
                        </button>
                    </div>
                </div>
            </div>

            {toolSheet}
            <ReadingOptions open={optionsOpen} onClose={() => setOptionsOpen(false)} choices={choices} />
        </div>
    );
}
