// Finding a surah by name, number or meaning, and the surahs of each juz.
import { isVerse, type VerseRef } from "@/lib/sittings";
import { type SurahInfo } from "@/lib/surah-list";

// Names are compared without accents, apostrophes, hyphens or a leading "al-".
const fold = (text: string) =>
    text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’`\-–.\s]/g, "");
const bare = (text: string) => {
    const f = fold(text);
    return f.startsWith("al") ? f.slice(2) : f;
};

export function matchesSurah(surah: SurahInfo, query: string): boolean {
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

const JUZ_FIRST = [
    "1:1", "2:142", "2:253", "3:93", "4:24", "4:148", "5:82", "6:111", "7:88", "8:41",
    "9:93", "11:6", "12:53", "15:1", "17:1", "18:75", "21:1", "23:1", "25:21", "27:56",
    "29:46", "33:31", "36:28", "39:32", "41:47", "46:1", "51:31", "58:1", "67:1", "78:1",
];
export interface JuzRow {
    number: number;
    first: VerseRef;
}
export const JUZ: JuzRow[] = JUZ_FIRST.flatMap((key, i) => {
    const parts = key.split(":");
    const first = { surah: Number(parts[0]), ayah: Number(parts[1]) };
    return isVerse(first) ? [{ number: i + 1, first }] : [];
});

/** Every surah with a verse in this juz. */
export function surahsInJuz(juz: number): number[] {
    const first = JUZ[juz - 1].first.surah;
    const next = JUZ[juz]?.first;
    const last = !next ? 114 : next.ayah === 1 ? next.surah - 1 : next.surah;
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
