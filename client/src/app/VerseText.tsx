import { memo, useRef, type KeyboardEvent } from "react";
import { Volume2 } from "lucide-react";
import TajweedText from "@/components/TajweedText";
import type { AppVerse } from "@/lib/app-verses";
import { getSurah } from "@/lib/surah-list";
import { TRANSLATIONS } from "@/lib/study-editions";
import { cn } from "@/lib/utils";

export const BISMILLAH = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
export const verseDomId = (surah: number, ayah: number) => `ayah-${surah}-${ayah}`;

let wordAudio: HTMLAudioElement | null = null;
export function stopWord() {
    wordAudio?.pause();
}
function playWord(url: string) {
    wordAudio ??= new Audio();
    wordAudio.src = url;
    void wordAudio.play().catch(() => undefined);
}

// The verse number is drawn below, so the one inside the tajweed text is left out.
const VERSE_END = /\s*<span class=["']?end[\s\S]*$/;

const isUrdu = (id: string) => TRANSLATIONS.find((t) => t.id === id)?.language === "Urdu";

function Translation({ text, id, muted }: { text: string; id: string; muted?: boolean }) {
    if (!text) return null;
    const urdu = isUrdu(id);
    return (
        <p dir={urdu ? "rtl" : "ltr"} lang={urdu ? "ur" : undefined} className={cn("mt-2", urdu ? "text-right font-noto-nastaliq text-lg leading-loose" : "app-serif leading-normal", muted ? "text-base text-[var(--app-muted)]" : !urdu && "text-[1.12rem]", !muted && "text-[var(--app-soft-ink)]")}>
            {text}
        </p>
    );
}

interface VerseTextProps {
    verse: AppVerse;
    arabicRem: number;
    tajweed: boolean;
    translation: string;
    second: string;
    current: boolean;
    /** Index of the word whose meaning is open in this verse, or -1. */
    word: number;
    onWord: (verse: AppVerse, word: number) => void;
    onSelect: (verse: AppVerse) => void;
}

/** One verse: Arabic with tappable words, then its translations. */
const VerseText = memo(function VerseText({ verse, arabicRem, tajweed, translation, second, current, word, onWord, onSelect }: VerseTextProps) {
    const pressed = useRef(false);
    const open = word >= 0 ? verse.words[word] : undefined;
    const tapWord = (i: number) => onWord(verse, i === word ? -1 : i);
    const onKey = (e: KeyboardEvent, i: number) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        tapWord(i);
    };

    return (
        <article
            id={verseDomId(verse.surah, verse.ayah)}
            aria-label={`${getSurah(verse.surah)?.englishName} verse ${verse.ayah}`}
            aria-current={current || undefined}
            className="relative px-5 py-4"
            onPointerDown={() => (pressed.current = true)}
            onClick={() => {
                // Selecting text to copy must not move the reader's place.
                if (pressed.current && !window.getSelection()?.toString()) onSelect(verse);
                pressed.current = false;
            }}
        >
            <span aria-hidden className={cn("absolute bottom-5 left-1.5 top-5 w-[3px] rounded-full transition-colors", current ? "bg-[var(--app-accent)]" : "bg-transparent")} />
            <div dir="rtl" lang="ar" className="font-amiri text-[var(--app-ink)]" style={{ fontSize: `${arabicRem}rem`, lineHeight: 2.45 }}>
                {tajweed && verse.tajweed ? (
                    <TajweedText html={verse.tajweed.replace(VERSE_END, "")} className="inline" />
                ) : verse.words.length ? (
                    verse.words.map((w, i) => (
                        <span key={i}>
                            <span
                                role="button"
                                tabIndex={0}
                                aria-expanded={i === word}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (!window.getSelection()?.toString()) tapWord(i);
                                }}
                                onKeyDown={(e) => onKey(e, i)}
                                className={cn("rounded-lg", i === word && "bg-[var(--app-mark)]")}
                            >
                                {w.text}
                            </span>{" "}
                        </span>
                    ))
                ) : (
                    <>{verse.arabic} </>
                )}
                {tajweed && verse.tajweed && " "}
                <span className="app-ui inline-grid h-[1.75rem] min-w-[1.75rem] place-items-center rounded-full border border-[var(--app-accent)] px-1 align-middle text-[0.8rem] font-semibold leading-none text-[var(--app-accent)]">{verse.ayah}</span>
                {verse.sajda && <span className="app-ui mr-2 align-middle text-[0.85rem] font-semibold text-[var(--app-accent)]">Sajda</span>}
            </div>

            {open && (
                <div className="my-2 flex min-h-14 items-center gap-3 rounded-2xl bg-[var(--app-deep)] py-1.5 pl-4 pr-1.5 text-[var(--app-card)]" onClick={(e) => e.stopPropagation()}>
                    <span dir="rtl" lang="ar" className="font-amiri text-[1.5rem] leading-relaxed">{open.text}</span>
                    <span role="status" className="min-w-0 flex-1">
                        <span className="block font-semibold leading-tight">{open.meaning}</span>
                        <span className="block text-[0.85rem] opacity-85">{open.transliteration}</span>
                    </span>
                    {open.audio && (
                        <button type="button" aria-label="Hear this word" onClick={() => open.audio && playWord(open.audio)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full">
                            <Volume2 className="h-5 w-5" />
                        </button>
                    )}
                </div>
            )}

            <Translation text={verse.translation} id={translation} />
            <Translation text={verse.second} id={second} muted />
        </article>
    );
});
export default VerseText;

/** Surah name and bismillah, shown where a surah begins. */
export function SurahOpening({ surah }: { surah: number }) {
    const info = getSurah(surah);
    if (!info) return null;
    return (
        <div className="px-5 pb-1 pt-6 text-center">
            <h2 className="text-[1.7rem] font-normal">{info.englishName}</h2>
            <p className="text-[0.95rem] text-[var(--app-muted)]">{info.meaning} · {info.ayahs} verses</p>
            {surah !== 1 && surah !== 9 && <p dir="rtl" lang="ar" className="mt-3 font-amiri text-[1.7rem] leading-loose">{BISMILLAH}</p>}
        </div>
    );
}
