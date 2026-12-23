import { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import {
    AlignJustify, BookOpen, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight,
    Copy, Languages, List, Play, Star, StickyNote, Upload,
} from "lucide-react";
import { toast } from "sonner";
import AppSheet from "@/app/AppSheet";
import TafsirPanel from "@/components/TafsirPanel";
import SimilarVersesPanel from "@/components/SimilarVersesPanel";
import type { AppVerse } from "@/lib/app-verses";
import { getSurah } from "@/lib/surah-list";
import { TAFSIRS, TRANSLATIONS } from "@/lib/study-editions";
import { copyText, shareText } from "@/lib/share-file";

const VerseActionsModal = lazy(() => import("@/components/VerseActionsModal"));
const CompareTranslationsModal = lazy(() => import("@/components/CompareTranslationsModal"));

const TAFSIR_KEY = "mq-app-tafsir";
const DEFAULT_TAFSIR = "en-tafisr-ibn-kathir";

type View = "tools" | "tafsir" | "words" | "similar";

interface VerseToolsProps {
    verse: AppVerse | null;
    onClose: () => void;
    onPlay: (v: AppVerse) => void;
    bookmarked: boolean;
    onBookmark: (v: AppVerse) => void;
    translationId: string;
    start?: "tools" | "tafsir";
}

function readTafsir(): string {
    try {
        const saved = localStorage.getItem(TAFSIR_KEY);
        if (saved && TAFSIRS.some((t) => t.slug === saved)) return saved;
    } catch {
        /* storage blocked */
    }
    return DEFAULT_TAFSIR;
}

const verseKey = (v: AppVerse) => `${v.surah}:${v.ayah}`;
const verseLabel = (v: AppVerse) => `${getSurah(v.surah)?.englishName ?? "Surah"}, verse ${v.ayah}`;

function shareParts(v: AppVerse, translationId: string) {
    const name = getSurah(v.surah)?.englishName ?? "Quran";
    const edition = TRANSLATIONS.find((t) => t.id === translationId)?.name ?? "Translation";
    return {
        title: `${name} ${verseKey(v)}`,
        text: `${v.arabic}\n\n${v.translation}\n\n${name} ${verseKey(v)}, ${edition}`,
        url: `https://masteringquran.com/quran/${v.surah}/${v.ayah}`,
    };
}

function Square({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex min-h-[4.5rem] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl bg-[var(--app-soft)] px-1 py-2 text-center text-[0.85rem] font-medium leading-tight text-[var(--app-deep)]"
        >
            {icon}
            <span className="w-full break-words">{label}</span>
        </button>
    );
}

function Row({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex min-h-[3.25rem] w-full items-center gap-3.5 py-2 text-left text-[1.05rem] text-[var(--app-ink)]"
        >
            <span className="grid flex-none place-items-center text-[var(--app-accent)]">{icon}</span>
            <span className="min-w-0 flex-1 break-words">{label}</span>
            <ChevronRight className="h-[1.1rem] w-[1.1rem] flex-none text-[var(--app-muted)]" />
        </button>
    );
}

function BackToTools({ onClick }: { onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-full pr-4 text-[0.95rem] font-medium text-[var(--app-deep)]"
        >
            <ChevronLeft className="h-5 w-5 flex-none" />
            All tools
        </button>
    );
}

export default function VerseTools({
    verse, onClose, onPlay, bookmarked, onBookmark, translationId, start,
}: VerseToolsProps) {
    const [held, setHeld] = useState<AppVerse | null>(null);
    const [view, setView] = useState<View>("tools");
    const [slug, setSlug] = useState(readTafsir);
    const [actionVerse, setActionVerse] = useState<AppVerse | null>(null);
    const [compareKey, setCompareKey] = useState<string | null>(null);

    useEffect(() => {
        if (!verse) return;
        setHeld(verse);
        setView(start === "tafsir" ? "tafsir" : "tools");
    }, [verse, start]);

    const v = verse ?? held;

    const chooseTafsir = (next: string) => {
        setSlug(next);
        try {
            localStorage.setItem(TAFSIR_KEY, next);
        } catch {
            /* storage blocked */
        }
    };

    const share = async () => {
        if (!v) return;
        const parts = shareParts(v, translationId);
        try {
            const result = await shareText(parts.title, parts.text, parts.url);
            if (result === "unsupported") toast("Sharing is not available here");
        } catch (e) {
            if (e instanceof Error && e.name === "AbortError") return;
            toast.error("Could not share this verse");
        }
    };

    const copy = async () => {
        if (!v) return;
        const parts = shareParts(v, translationId);
        try {
            await copyText(`${parts.text}\n${parts.url}`);
            toast("Verse copied");
        } catch {
            toast.error("Could not copy this verse");
        }
    };

    const openActions = () => {
        if (!v) return;
        setActionVerse(v);
        onClose();
    };

    const openCompare = () => {
        if (!v) return;
        setCompareKey(verseKey(v));
        onClose();
    };

    const title = !v ? "Verse" : view === "tafsir" ? "Tafsir" : view === "words" ? "Word by word" : view === "similar" ? "Similar verses" : verseLabel(v);
    const editionName = TAFSIRS.find((t) => t.slug === slug)?.name ?? "";

    return (
        <>
            <AppSheet open={Boolean(verse)} onClose={onClose} title={title} tall={view !== "tools"}>
                {v ? (
                    view === "tools" ? (
                        <div className="pb-2">
                            <div className="grid grid-cols-4 gap-2">
                                <Square
                                    icon={bookmarked ? <BookmarkCheck className="h-[1.35rem] w-[1.35rem]" /> : <Bookmark className="h-[1.35rem] w-[1.35rem]" />}
                                    label={bookmarked ? "Saved" : "Bookmark"}
                                    onClick={() => onBookmark(v)}
                                />
                                <Square icon={<StickyNote className="h-[1.35rem] w-[1.35rem]" />} label="Note" onClick={openActions} />
                                <Square icon={<Upload className="h-[1.35rem] w-[1.35rem]" />} label="Share" onClick={() => void share()} />
                                <Square icon={<Copy className="h-[1.35rem] w-[1.35rem]" />} label="Copy" onClick={() => void copy()} />
                            </div>
                            <div className="mt-2 divide-y divide-[var(--app-line)]">
                                <Row icon={<Play className="h-[1.35rem] w-[1.35rem]" />} label="Play from here" onClick={() => { onPlay(v); onClose(); }} />
                                <Row icon={<BookOpen className="h-[1.35rem] w-[1.35rem]" />} label="Tafsir" onClick={() => setView("tafsir")} />
                                {v.words.length ? (
                                    <Row icon={<List className="h-[1.35rem] w-[1.35rem]" />} label="Word by word" onClick={() => setView("words")} />
                                ) : null}
                                <Row icon={<Languages className="h-[1.35rem] w-[1.35rem]" />} label="Compare translations" onClick={openCompare} />
                                <Row icon={<AlignJustify className="h-[1.35rem] w-[1.35rem]" />} label="Similar verses" onClick={() => setView("similar")} />
                                <Row icon={<Star className="h-[1.35rem] w-[1.35rem]" />} label="Memorize" onClick={openActions} />
                            </div>
                        </div>
                    ) : (
                        <div>
                            <BackToTools onClick={() => setView("tools")} />
                            {view === "tafsir" ? (
                                <div>
                                    <label htmlFor="app-tafsir-edition" className="block text-[0.9rem] text-[var(--app-muted)]">
                                        Tafsir edition
                                    </label>
                                    <select
                                        id="app-tafsir-edition"
                                        value={slug}
                                        onChange={(e) => chooseTafsir(e.target.value)}
                                        className="mt-1 h-11 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-card)] px-3 text-[1rem] text-[var(--app-ink)]"
                                    >
                                        {TAFSIRS.map((t) => (
                                            <option key={t.slug} value={t.slug}>{t.name}</option>
                                        ))}
                                    </select>
                                    <div className="mt-4">
                                        <TafsirPanel key={slug} surah={v.surah} ayah={v.ayah} slug={slug} editionName={editionName} />
                                    </div>
                                </div>
                            ) : null}
                            {view === "words" ? (
                                <ul className="divide-y divide-[var(--app-line)]">
                                    {v.words.map((w, i) => (
                                        <li key={`${verseKey(v)}-${i}`} className="grid grid-cols-2 items-baseline gap-3 py-3">
                                            <div className="min-w-0">
                                                <div className="break-words text-[1rem] text-[var(--app-ink)]">{w.meaning}</div>
                                                <div className="break-words text-[0.85rem] text-[var(--app-muted)]">{w.transliteration}</div>
                                            </div>
                                            <div dir="rtl" lang="ar" className="font-amiri min-w-0 break-words text-right text-[1.5rem] leading-[1.8] text-[var(--app-ink)]">
                                                {w.text}
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                            {view === "similar" ? <SimilarVersesPanel verseKey={verseKey(v)} /> : null}
                        </div>
                    )
                ) : null}
            </AppSheet>

            {actionVerse ? (
                <Suspense fallback={null}>
                    <VerseActionsModal surah={actionVerse.surah} ayah={actionVerse.ayah} onClose={() => setActionVerse(null)} />
                </Suspense>
            ) : null}
            {compareKey ? (
                <Suspense fallback={null}>
                    <CompareTranslationsModal verseKey={compareKey} onClose={() => setCompareKey(null)} />
                </Suspense>
            ) : null}
        </>
    );
}
