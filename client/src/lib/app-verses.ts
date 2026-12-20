// Verses for the app's reader. The day's portions are kept on the phone so they open without a
// connection. Quran Foundation asks that saved text be refreshed within 7 days, so older copies
// are deleted rather than shown.
import { fetchAllVerses } from "@/lib/fetch-verses";
import { DEFAULT_RECITER, verseAudioId } from "@/lib/reciters";
import { currentPortion, finishPortion, pageOf, type Portion, type SittingPlan, type VerseRef } from "@/lib/sittings";
import { globalAyahNumber } from "@/lib/surah-list";

export interface AppWord {
    text: string;
    meaning: string;
    transliteration: string;
    audio?: string;
}

export interface AppVerse {
    surah: number;
    ayah: number;
    arabic: string;
    tajweed?: string;
    translation: string;
    /** The second translation, or "" when it is off. */
    second: string;
    audio?: string;
    sajda: boolean;
    /** The verse's own words with meanings, or [] when they don't line up with the verse text. */
    words: AppWord[];
}

export type SectionKind = "surah" | "juz" | "page" | "hizb" | "rub" | "manzil";
export interface Section {
    kind: SectionKind;
    number: number;
}
export interface VerseOptions {
    reciter: string;
    translation: string;
    /** Second translation id, or "" for none. */
    second: string;
}

const ENDPOINT: Record<SectionKind, string> = { surah: "by_chapter", juz: "by_juz", page: "by_page", hizb: "by_hizb", rub: "by_rub", manzil: "by_manzil" };
export const SECTION_LIMIT: Record<SectionKind, number> = { surah: 114, juz: 30, page: 604, hizb: 60, rub: 240, manzil: 7 };
export const SECTION_LABEL: Record<SectionKind, string> = { surah: "Surah", juz: "Juz", page: "Page", hizb: "Hizb", rub: "Rub al-Hizb", manzil: "Manzil" };

const clean = (text?: string | null) => (text || "").replace(/<sup[^>]*>.*?<\/sup>/g, "").replace(/<[^>]+>/g, "").trim();
const absoluteAudio = (url?: string | null) =>
    !url ? undefined : url.startsWith("http") ? url : url.startsWith("//") ? `https:${url}` : `https://verses.quran.com/${url}`;

// Pause marks stand on their own in the verse text but belong to the word before them
// (a section mark that opens a verse belongs to the word after it).
const PAUSE_ONLY = /^[\u06D6-\u06ED\u08D6-\u08FF\s]+$/;
export function splitWords(arabic: string): string[] {
    const out: string[] = [];
    for (const token of arabic.trim().split(/\s+/)) {
        if (out.length && (PAUSE_ONLY.test(token) || PAUSE_ONLY.test(out[out.length - 1]))) out[out.length - 1] += ` ${token}`;
        else out.push(token);
    }
    return out;
}

function mapVerse(v: any, options: VerseOptions): AppVerse {
    const [surah, ayah] = String(v.verse_key).split(":").map(Number);
    const translation = (id: string) => (id ? clean(v.translations?.find((t: any) => String(t.resource_id) === id)?.text) : "");
    const arabic = v.text_uthmani || "";
    const parts = splitWords(arabic);
    const words = (v.words ?? []).filter((w: any) => w.char_type_name === "word");
    return {
        surah,
        ayah,
        arabic,
        tajweed: v.text_uthmani_tajweed || undefined,
        translation: translation(options.translation),
        second: translation(options.second),
        audio: absoluteAudio(v.audio?.url),
        sajda: Boolean(v.sajdah_type ?? v.sajdah_number),
        words:
            words.length === parts.length
                ? words.map((w: any, i: number) => ({ text: parts[i], meaning: w.translation?.text ?? "", transliteration: w.transliteration?.text ?? "", audio: absoluteAudio(w.audio_url) }))
                : [],
    };
}

async function fetchSection({ kind, number }: Section, options: VerseOptions): Promise<AppVerse[]> {
    const translations = [options.translation, options.second].filter(Boolean).join(",");
    const raw = await fetchAllVerses(
        `https://api.quran.com/api/v4/verses/${ENDPOINT[kind]}/${number}?translations=${translations}&audio=${verseAudioId(options.reciter)}&words=true&word_fields=text_uthmani&fields=text_uthmani,text_uthmani_tajweed,sajdah_type`,
    );
    const verses = raw.map((v) => mapVerse(v, options));
    if (!verses.length) throw new Error("No verses");
    return verses;
}

// ---- pages kept for offline reading ----

const CACHE_KEY = "mq-app-pages";
const MAX_AGE = 7 * 86_400_000;
const REFRESH_AGE = 4 * 86_400_000;
interface SavedPage {
    at: number;
    verses: AppVerse[];
}
type Saved = Record<string, SavedPage>;

const cacheId = (page: number, o: VerseOptions) => [page, o.translation, o.second, o.reciter].join("|");

function readSaved(now = Date.now()): Saved {
    try {
        const all = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}") as Saved;
        return Object.fromEntries(Object.entries(all).filter(([, p]) => p?.verses?.length && now - p.at < MAX_AGE && p.at <= now + 60_000));
    } catch {
        return {};
    }
}
function writeSaved(saved: Saved): void {
    const entries = Object.entries(saved).sort((a, b) => b[1].at - a[1].at);
    // If the phone's storage is full, keep fewer pages rather than none.
    for (let keep = entries.length; keep >= 0; keep = keep > 1 ? Math.floor(keep / 2) : keep - 1) {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, keep))));
            return;
        } catch {
            /* try with fewer */
        }
    }
}

async function loadPage(page: number, options: VerseOptions): Promise<AppVerse[]> {
    const id = cacheId(page, options);
    const hit = readSaved()[id];
    if (hit && Date.now() - hit.at < REFRESH_AGE) return hit.verses;
    try {
        const verses = await fetchSection({ kind: "page", number: page }, options);
        writeSaved({ ...readSaved(), [id]: { at: Date.now(), verses } });
        return verses;
    } catch (e) {
        if (hit) return hit.verses;
        throw e;
    }
}

const inPortion = (v: AppVerse, p: Portion) => {
    const n = globalAyahNumber(v.surah, v.ayah);
    return n >= globalAyahNumber(p.from.surah, p.from.ayah) && n <= globalAyahNumber(p.to.surah, p.to.ayah);
};
const pagesOf = (p: Portion) => Array.from({ length: p.lastPage - p.firstPage + 1 }, (_, i) => p.firstPage + i);

/** The verses of a portion, from the phone when they are saved. Throws when offline and not saved. */
export async function loadPortion(portion: Portion, options: VerseOptions): Promise<AppVerse[]> {
    const pages: AppVerse[][] = [];
    for (const page of pagesOf(portion)) pages.push(await loadPage(page, options));
    const verses = pages.flat().filter((v) => inPortion(v, portion));
    if (verses.length !== portion.verses) throw new Error("Some verses are missing");
    return verses;
}

/** A whole surah, juz, page and so on. */
export const loadSection = (section: Section, options: VerseOptions): Promise<AppVerse[]> =>
    section.kind === "page" ? loadPage(section.number, options) : fetchSection(section, options);

const recent = new Map<string, Promise<AppVerse[]>>();
/** One verse for the player. Uses a page already kept on the phone, but saves nothing new. */
export async function loadVerseText(verse: VerseRef, translation: string): Promise<AppVerse> {
    const page = pageOf(verse);
    const options = { reciter: DEFAULT_RECITER, translation, second: "" };
    const key = `${page}|${translation}`;
    let verses = recent.get(key);
    if (!verses) {
        const kept = Object.entries(readSaved()).find(([id]) => id.startsWith(`${page}|${translation}|`));
        verses = kept ? Promise.resolve(kept[1].verses) : fetchSection({ kind: "page", number: page }, options);
        recent.set(key, verses);
        if (recent.size > 8) recent.delete(recent.keys().next().value!);
        verses.catch(() => recent.delete(key));
    }
    const found = (await verses).find((v) => v.surah === verse.surah && v.ayah === verse.ayah);
    if (!found) throw new Error("No verse");
    return found;
}

/** Saves the coming day's portions and drops pages already passed or over 7 days old. Safe to call often. */
export async function keepPortionsReady(plan: SittingPlan, options: VerseOptions): Promise<void> {
    const pages: number[] = [];
    let p: SittingPlan = plan;
    for (let i = 0; i < plan.prayers.length + 1; i++) {
        for (const page of pagesOf(currentPortion(p))) if (!pages.includes(page)) pages.push(page);
        p = finishPortion(p, "", null);
    }
    const wanted = pages.map((page) => cacheId(page, options));
    writeSaved(Object.fromEntries(Object.entries(readSaved()).filter(([id]) => wanted.includes(id))));
    for (const page of pages) await loadPage(page, options);
}

// ---- reading choices, shared with the website's reader where it has them ----

const get = (key: string) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const set = (key: string, value: string) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* storage blocked */
    }
};
export const loadTranslation = () => get("mq-translation") || "20";
export const saveTranslation = (id: string) => set("mq-translation", id);
export const loadSecondTranslation = () => get("mq-app-second") ?? "";
export const saveSecondTranslation = (id: string) => set("mq-app-second", id);
