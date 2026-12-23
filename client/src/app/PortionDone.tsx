import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Upload } from "lucide-react";
import { toast } from "sonner";
import type { AppVerse } from "@/lib/app-verses";
import { loadTranslation } from "@/lib/app-verses";
import { portionTitle, type Portion, type SittingPrayer, type VerseRef } from "@/lib/sittings";
import { getSurah } from "@/lib/surah-list";
import { TRANSLATIONS } from "@/lib/study-editions";
import { shareText } from "@/lib/share-file";
import { useTheme } from "@/contexts/ThemeContext";

interface PortionDoneProps {
    portion: Portion;
    verses: AppVerse[];
    prayer: SittingPrayer | null;
    next: Portion;
    nextPrayer: SittingPrayer | null;
    isBookmarked: (v: VerseRef) => boolean;
    onBookmark: (v: AppVerse) => void;
    onTafsir: (v: AppVerse) => void;
    onKeepReading: () => void;
}

const PRAYER_NAME: Record<SittingPrayer, string> = {
    fajr: "Fajr",
    dhuhr: "Dhuhr",
    asr: "Asr",
    maghrib: "Maghrib",
    isha: "Isha",
};

const SKY = "linear-gradient(180deg,#8fc3dc,#bcdde6 30%,#f2ead0 62%,var(--app-paper) 90%)";

function Action({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-2xl bg-[var(--app-soft)] px-1 text-[0.9rem] font-semibold text-[var(--app-deep)]"
        >
            <span className="grid flex-none place-items-center">{icon}</span>
            <span className="break-words">{label}</span>
        </button>
    );
}

export default function PortionDone({
    portion, verses, prayer, next, nextPrayer, isBookmarked, onBookmark, onTafsir, onKeepReading,
}: PortionDoneProps) {
    const { theme } = useTheme();
    const dark = theme === "dark";
    const [index, setIndex] = useState(() => {
        const kept = verses.findIndex((v) => isBookmarked({ surah: v.surah, ayah: v.ayah }));
        return Math.max(0, kept);
    });

    const edition = useMemo(() => {
        const id = loadTranslation();
        return TRANSLATIONS.find((t) => t.id === id)?.name ?? "Translation";
    }, []);

    const at = Math.min(Math.max(index, 0), Math.max(0, verses.length - 1));
    const verse = verses[at];
    const kept = verse ? isBookmarked({ surah: verse.surah, ayah: verse.ayah }) : false;

    const share = async () => {
        if (!verse) return;
        const name = getSurah(verse.surah)?.englishName ?? "Quran";
        const key = `${verse.surah}:${verse.ayah}`;
        try {
            const result = await shareText(
                `${name} ${key}`,
                `${verse.arabic}\n\n${verse.translation}\n\n${name} ${key}, ${edition}`,
                `https://masteringquran.com/quran/${verse.surah}/${verse.ayah}`,
            );
            if (result === "unsupported") toast("Sharing is not available here");
        } catch (e) {
            if (e instanceof Error && e.name === "AbortError") return;
            toast.error("Could not share this verse");
        }
    };

    const nextLine = nextPrayer
        ? `Next: ${portionTitle(next)}, after ${PRAYER_NAME[nextPrayer]}`
        : `Next: ${portionTitle(next)}, whenever you are ready`;

    return (
        <div className="relative">
            <div aria-hidden className="fixed inset-0 z-0" style={{ background: dark ? "var(--app-paper)" : SKY }} />
            <div
                className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-[calc(3.25rem+env(safe-area-inset-top))]"
                style={{ color: dark ? "var(--app-ink)" : "#12303d" }}
            >
                <h1 className="text-[2.1rem] font-normal leading-[1.12]">
                    {prayer ? `That’s your reading after ${PRAYER_NAME[prayer]}` : "That’s your reading"}
                </h1>
                <p className="mt-2.5 text-[1.05rem] leading-[1.45]">
                    {portionTitle(portion)}. Your place is saved.
                </p>

                {verse ? (
                    <section className="mt-8 rounded-[1.5rem] bg-[var(--app-card)] p-5 text-[var(--app-ink)]">
                        <h2 className="app-ui text-[0.95rem] font-semibold leading-snug text-[var(--app-accent)]">
                            Choose a verse to keep
                        </h2>
                        <p dir="rtl" lang="ar" className="font-amiri mt-2 break-words text-[1.6rem] leading-[2.45]">
                            {verse.arabic}
                        </p>
                        <p className="app-serif mt-2 break-words text-[1.05rem] leading-[1.5] text-[var(--app-soft-ink)]">
                            {verse.translation}
                        </p>
                        <p className="mt-2 text-[0.85rem] text-[var(--app-muted)]">
                            {getSurah(verse.surah)?.englishName ?? "Quran"} {verse.surah}:{verse.ayah} · {edition}
                        </p>

                        <div className="mt-3 flex items-center justify-center gap-4">
                            <button
                                type="button"
                                aria-label="Previous verse"
                                disabled={at <= 0}
                                onClick={() => setIndex(at - 1)}
                                className="grid h-11 w-11 flex-none place-items-center rounded-full bg-[var(--app-soft)] text-[var(--app-deep)] disabled:opacity-40"
                            >
                                <ChevronLeft className="h-5 w-5" />
                            </button>
                            <span aria-live="polite" className="text-[0.9rem] text-[var(--app-muted)]">
                                {`Verse ${at + 1} of ${verses.length}`}
                            </span>
                            <button
                                type="button"
                                aria-label="Next verse"
                                disabled={at >= verses.length - 1}
                                onClick={() => setIndex(at + 1)}
                                className="grid h-11 w-11 flex-none place-items-center rounded-full bg-[var(--app-soft)] text-[var(--app-deep)] disabled:opacity-40"
                            >
                                <ChevronRight className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2.5">
                            <Action
                                icon={kept ? <BookmarkCheck className="h-[1.15rem] w-[1.15rem]" /> : <Bookmark className="h-[1.15rem] w-[1.15rem]" />}
                                label={kept ? "Kept" : "Keep"}
                                onClick={() => onBookmark(verse)}
                            />
                            <Action icon={<Upload className="h-[1.15rem] w-[1.15rem]" />} label="Share" onClick={() => void share()} />
                            <Action icon={<BookOpen className="h-[1.15rem] w-[1.15rem]" />} label="Tafsir" onClick={() => onTafsir(verse)} />
                        </div>
                    </section>
                ) : null}

                <div className="min-h-8 flex-1" />

                <p className="mb-3.5 text-center text-[0.95rem] leading-snug">{nextLine}</p>
                <Link
                    to="/"
                    className="grid h-14 place-items-center rounded-full bg-[var(--app-accent)] text-[1.05rem] font-semibold text-[var(--app-on-accent)]"
                >
                    Done
                </Link>
                <button type="button" onClick={onKeepReading} className="mt-1 h-12 text-[1rem] font-semibold">
                    Keep reading
                </button>
            </div>
        </div>
    );
}
