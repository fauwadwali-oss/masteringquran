import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, Search, Trash2, X } from "lucide-react";
import { PAGE_STARTS } from "@/lib/mushaf-pages";
import { SURAHS, getSurah, type SurahInfo } from "@/lib/surah-list";
import { isVerse, loadPlan, loadReadingPlace, verseFromGlobal, type VerseRef } from "@/lib/sittings";
import { useAppBookmarks } from "@/app/useAppBookmarks";
import { cn } from "@/lib/utils";

const TABS = ["surah", "juz", "page", "saved"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { surah: "Surah", juz: "Juz", page: "Page", saved: "Saved" };
const TAB_KEY = "mq-library-tab";

const readTab = (): Tab => {
    try {
        const saved = sessionStorage.getItem(TAB_KEY);
        return TABS.includes(saved as Tab) ? (saved as Tab) : "surah";
    } catch {
        return "surah";
    }
};

// Names are compared without accents, apostrophes, hyphens or a leading "al-".
const fold = (text: string) =>
    text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’`\-–.\s]/g, "");
const bare = (text: string) => {
    const f = fold(text);
    return f.startsWith("al") ? f.slice(2) : f;
};

function matches(surah: SurahInfo, query: string): boolean {
    const raw = query.trim();
    if (!raw) return true;
    if (/^\d+$/.test(raw)) return String(surah.number).startsWith(raw);
    const f = fold(raw);
    const b = bare(raw);
    return (
        fold(surah.englishName).includes(f) ||
        (b.length >= 2 && bare(surah.englishName).includes(b)) ||
        fold(surah.meaning).includes(f) ||
        surah.arabicName.includes(raw) ||
        fold(surah.arabicName).includes(f)
    );
}

const jumpRef = (query: string): VerseRef | null => {
    const parts = /^\s*(\d{1,3})\s*:\s*(\d{1,3})\s*$/.exec(query);
    if (!parts) return null;
    const ref = { surah: Number(parts[1]), ayah: Number(parts[2]) };
    return isVerse(ref) ? ref : null;
};

const refLabel = (v: VerseRef) => `${getSurah(v.surah)?.englishName ?? "Surah"}, verse ${v.ayah}`;

const JUZ_FIRST = [
    "1:1", "2:142", "2:253", "3:93", "4:24", "4:148", "5:82", "6:111", "7:88", "8:41",
    "9:93", "11:6", "12:53", "15:1", "17:1", "18:75", "21:1", "23:1", "25:21", "27:56",
    "29:46", "33:31", "36:28", "39:32", "41:47", "46:1", "51:31", "58:1", "67:1", "78:1",
];
interface JuzRow {
    number: number;
    first: VerseRef;
}
const JUZ: JuzRow[] = JUZ_FIRST.flatMap((key, i) => {
    const parts = key.split(":");
    const first = { surah: Number(parts[0]), ayah: Number(parts[1]) };
    return isVerse(first) ? [{ number: i + 1, first }] : [];
});

function Card({ children }: { children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-[1.25rem] border border-[var(--app-line)] bg-[var(--app-card)]">
            {children}
        </div>
    );
}

/** The portion's own place opens the portion, whose text is kept on the phone for offline. */
function continuePath(place: VerseRef): string {
    const plan = loadPlan();
    const at = plan?.at ?? plan?.next;
    return at && at.surah === place.surah && at.ayah === place.ayah ? "/read" : `/quran/${place.surah}/${place.ayah}`;
}

function ContinueRow({ place }: { place: VerseRef }) {
    return (
        <Link
            to={continuePath(place)}
            className="mt-4 flex min-h-[3.75rem] items-center gap-3 rounded-[1.25rem] border border-[var(--app-line)] bg-[var(--app-card)] px-4 py-3"
        >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--app-mark)] text-[var(--app-deep)]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[0.85rem] text-[var(--app-muted)]">Continue</span>
                <span className="block text-[1.05rem] leading-snug">{refLabel(place)}</span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-[var(--app-muted)]" aria-hidden="true" />
        </Link>
    );
}

function SurahRow({ surah }: { surah: SurahInfo }) {
    return (
        <Link
            to={`/quran/${surah.number}`}
            className="flex min-h-[3.75rem] items-center gap-3 border-b border-[var(--app-line)] px-4 py-3 last:border-b-0"
        >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--app-soft)] text-[0.85rem] text-[var(--app-soft-ink)]">
                {surah.number}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[1.05rem] leading-snug">{surah.englishName}</span>
                <span className="block text-[0.85rem] leading-snug text-[var(--app-muted)]">
                    {surah.meaning} · {surah.ayahs} verses
                </span>
            </span>
            <span
                dir="rtl"
                lang="ar"
                className="font-amiri max-w-[38%] shrink-0 text-right text-[1.2rem] leading-tight text-[var(--app-soft-ink)]"
            >
                {surah.arabicName}
            </span>
        </Link>
    );
}

function JuzList() {
    return (
        <Card>
            {JUZ.map((j) => (
                <Link
                    key={j.number}
                    to={`/quran?juz=${j.number}`}
                    className="flex min-h-[3.5rem] items-center gap-3 border-b border-[var(--app-line)] px-4 py-3 last:border-b-0"
                >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--app-soft)] text-[0.85rem] text-[var(--app-soft-ink)]">
                        {j.number}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[1.05rem] leading-snug">Juz {j.number}</span>
                        <span className="block text-[0.85rem] leading-snug text-[var(--app-muted)]">
                            {refLabel(j.first)}
                        </span>
                    </span>
                    <ArrowRight className="h-5 w-5 shrink-0 text-[var(--app-muted)]" aria-hidden="true" />
                </Link>
            ))}
        </Card>
    );
}

function SectionJump({ id, label, max, param }: { id: string; label: string; max: number; param: string }) {
    const navigate = useNavigate();
    const [value, setValue] = useState("1");
    const n = Number(value);
    const valid = Number.isInteger(n) && n >= 1 && n <= max;
    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                if (valid) navigate(`/quran?${param}=${n}`);
            }}
            className="border-t border-[var(--app-line)] px-4 py-3"
        >
            <label htmlFor={id} className="block text-[0.95rem] text-[var(--app-soft-ink)]">
                {label}
            </label>
            <div className="mt-1.5 flex gap-2">
                <input
                    id={id}
                    type="number"
                    min={1}
                    max={max}
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    className="h-11 min-w-0 flex-1 rounded-[0.9rem] border border-[var(--app-line)] bg-[var(--app-paper)] px-3 text-[1rem] text-[var(--app-ink)] outline-none"
                />
                <button
                    type="submit"
                    disabled={!valid}
                    aria-label={`Go to ${label.toLowerCase()}`}
                    className="h-11 shrink-0 rounded-[0.9rem] bg-[var(--app-accent)] px-5 text-[0.95rem] text-[var(--app-on-accent)] disabled:opacity-50"
                >
                    Go
                </button>
            </div>
            <p className="mt-1.5 text-[0.85rem] text-[var(--app-muted)]">1 to {max}</p>
        </form>
    );
}

function PagePanel() {
    const navigate = useNavigate();
    const [value, setValue] = useState("1");
    const n = Number(value);
    const valid = Number.isInteger(n) && n >= 1 && n <= 604;
    const start = valid ? PAGE_STARTS[n - 1] : undefined;
    const first = start === undefined ? null : verseFromGlobal(start);
    return (
        <Card>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (valid) navigate(`/quran?page=${n}`);
                }}
                className="px-4 py-3"
            >
                <label htmlFor="page-number" className="block text-[0.95rem] text-[var(--app-soft-ink)]">
                    Page
                </label>
                <div className="mt-1.5 flex gap-2">
                    <input
                        id="page-number"
                        type="number"
                        min={1}
                        max={604}
                        inputMode="numeric"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        className="h-11 min-w-0 flex-1 rounded-[0.9rem] border border-[var(--app-line)] bg-[var(--app-paper)] px-3 text-[1rem] text-[var(--app-ink)] outline-none"
                    />
                    <button
                        type="submit"
                        disabled={!valid}
                        aria-label="Go to page"
                        className="h-11 shrink-0 rounded-[0.9rem] bg-[var(--app-accent)] px-5 text-[0.95rem] text-[var(--app-on-accent)] disabled:opacity-50"
                    >
                        Go
                    </button>
                </div>
                <p className="mt-2 text-[0.9rem] leading-snug text-[var(--app-muted)]">
                    {first ? `Page ${n} begins in ${refLabel(first)}.` : "Choose a page from 1 to 604."}
                </p>
            </form>
            <SectionJump id="hizb-number" label="Hizb" max={60} param="hizb" />
            <SectionJump id="manzil-number" label="Manzil" max={7} param="manzil" />
        </Card>
    );
}

function SavedPanel() {
    const { bookmarks, toggleBookmark } = useAppBookmarks();
    if (!bookmarks.length) {
        return (
            <Card>
                <div className="px-4 py-5">
                    <p className="text-[1.05rem]">Nothing saved yet.</p>
                    <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">
                        While reading, tap Bookmark at the bottom of the screen. The verse waits here for you.
                    </p>
                </div>
            </Card>
        );
    }
    return (
        <Card>
            {bookmarks.map((b, i) => {
                const name = getSurah(b.surahNumber)?.englishName ?? b.surahName;
                return (
                    <div
                        key={`${b.surahNumber}:${b.verseNumber}:${i}`}
                        className="flex items-center gap-2 border-b border-[var(--app-line)] pr-2 last:border-b-0"
                    >
                        <Link
                            to={`/quran/${b.surahNumber}/${b.verseNumber}`}
                            className="min-h-[3.5rem] min-w-0 flex-1 py-3 pl-4"
                        >
                            <span className="block text-[1.05rem] leading-snug">{name}</span>
                            <span className="block text-[0.85rem] text-[var(--app-muted)]">Verse {b.verseNumber}</span>
                        </Link>
                        <button
                            type="button"
                            onClick={() => void toggleBookmark({ surah: b.surahNumber, ayah: b.verseNumber })}
                            aria-label={`Remove ${name}, verse ${b.verseNumber}`}
                            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--app-soft)] px-3 text-[0.85rem] text-[var(--app-soft-ink)]"
                        >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            <span>Remove</span>
                        </button>
                    </div>
                );
            })}
        </Card>
    );
}

export default function AppLibrary() {
    const navigate = useNavigate();
    const [place] = useState(loadReadingPlace);
    const [tab, setTab] = useState<Tab>(readTab);
    const [query, setQuery] = useState("");

    useEffect(() => {
        try {
            sessionStorage.setItem(TAB_KEY, tab);
        } catch {
            /* storage blocked */
        }
    }, [tab]);

    const trimmed = query.trim();
    const searching = trimmed.length > 0;
    const results = useMemo(() => SURAHS.filter((s) => matches(s, query)), [query]);
    const jump = jumpRef(query);

    const chooseTab = (next: Tab) => {
        setTab(next);
        setQuery("");
    };

    const onSubmit = () => {
        if (jump) {
            navigate(`/quran/${jump.surah}/${jump.ayah}`);
            return;
        }
        const only = results.length === 1 ? results[0] : undefined;
        if (only) navigate(`/quran/${only.number}`);
    };

    return (
        <div className="mx-auto w-full max-w-xl px-5 pb-12 pt-[calc(env(safe-area-inset-top)+1.25rem)] text-[var(--app-ink)]">
            <h1 className="text-[2rem] font-normal leading-tight">Quran</h1>

            {place ? <ContinueRow place={place} /> : null}

            <form
                className="mt-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    onSubmit();
                }}
            >
                <label htmlFor="library-filter" className="block text-[0.9rem] text-[var(--app-muted)]">
                    Find a surah
                </label>
                <div className="mt-1.5 flex items-center gap-2 rounded-[1rem] border border-[var(--app-line)] bg-[var(--app-card)] pl-3 pr-1">
                    <Search className="h-5 w-5 shrink-0 text-[var(--app-muted)]" aria-hidden="true" />
                    <input
                        id="library-filter"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Surah name or number, or 18:46"
                        className="h-11 min-w-0 flex-1 bg-transparent text-[1rem] text-[var(--app-ink)] outline-none placeholder:text-[var(--app-muted)]"
                    />
                    {query ? (
                        <button
                            type="button"
                            onClick={() => setQuery("")}
                            aria-label="Clear the filter"
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--app-muted)]"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                    ) : null}
                </div>
            </form>
            <Link to="/search" className="mt-1 inline-flex min-h-11 items-center text-[0.95rem] font-semibold text-[var(--app-accent)]">
                Search inside the verses
            </Link>

            {searching ? (
                <div className="mt-2">
                    {jump ? (
                        <Link to={`/quran/${jump.surah}/${jump.ayah}`} className="flex min-h-[3.5rem] items-center justify-between gap-3 rounded-[1.25rem] bg-[var(--app-soft)] px-4 text-[var(--app-deep)]">
                            <span className="font-semibold">Open {refLabel(jump)}</span>
                            <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
                        </Link>
                    ) : results.length ? (
                        <Card>{results.map((s) => <SurahRow key={s.number} surah={s} />)}</Card>
                    ) : (
                        <p className="py-6 text-center text-[var(--app-muted)]">No surah matches “{trimmed}”.</p>
                    )}
                </div>
            ) : (
                <>
                    <div role="group" aria-label="Browse by" className="my-2 flex rounded-2xl bg-[var(--app-soft)] p-1">
                        {TABS.map((t) => (
                            <button
                                key={t}
                                type="button"
                                aria-pressed={tab === t}
                                onClick={() => chooseTab(t)}
                                className={cn("min-h-11 min-w-0 flex-1 rounded-xl text-[0.95rem] font-semibold", tab === t ? "bg-[var(--app-card)] text-[var(--app-ink)] shadow-sm" : "text-[var(--app-muted)]")}
                            >
                                {TAB_LABEL[t]}
                            </button>
                        ))}
                    </div>
                    {tab === "surah" && <Card>{SURAHS.map((s) => <SurahRow key={s.number} surah={s} />)}</Card>}
                    {tab === "juz" && <JuzList />}
                    {tab === "page" && <PagePanel />}
                    {tab === "saved" && <SavedPanel />}
                </>
            )}
        </div>
    );
}
