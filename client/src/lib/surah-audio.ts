// Whole-surah recitation with the time of every verse and word, from Quran.com.
import { chapterAudioId } from "@/lib/reciters";
import { getSurah } from "@/lib/surah-list";

/** Times are milliseconds from the start of the file. */
export interface VerseTiming {
    ayah: number;
    from: number;
    to: number;
    /** Position of the word in the verse (from 1), start, end. */
    words: [number, number, number][];
}

export interface SurahAudio {
    url: string;
    timings: VerseTiming[];
}

const absolute = (url: string) => (url.startsWith("http") ? url : url.startsWith("//") ? `https:${url}` : `https://verses.quran.com/${url}`);

export function parseTimings(raw: unknown): VerseTiming[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .flatMap((t: any): VerseTiming[] => {
            const ayah = Number(String(t?.verse_key).split(":")[1]);
            const [from, to] = [Number(t?.timestamp_from), Number(t?.timestamp_to)];
            if (!Number.isInteger(ayah) || !(to > from)) return [];
            const segments: unknown[] = Array.isArray(t.segments) ? t.segments : [];
            const words = segments.filter((s): s is [number, number, number] => Array.isArray(s) && s.length >= 3 && s.every((n) => Number.isFinite(n)));
            return [{ ayah, from, to, words: words.map(([w, a, b]) => [w, a, b]) }];
        })
        .sort((a, b) => a.from - b.from);
}

export async function fetchSurahAudio(reciter: string, surah: number): Promise<SurahAudio> {
    const r = await fetch(`https://api.quran.com/api/v4/chapter_recitations/${chapterAudioId(reciter)}/${surah}?segments=true`);
    if (!r.ok) throw new Error(`chapter audio ${r.status}`);
    const file = (await r.json())?.audio_file;
    if (!file?.audio_url) throw new Error("no chapter audio");
    return { url: absolute(file.audio_url), timings: parseTimings(file.timestamps) };
}

/** The verse being recited at a moment, or null before the first one (the bismillah). */
export function timingAt(timings: VerseTiming[], ms: number): VerseTiming | null {
    let low = 0;
    let high = timings.length - 1;
    let found: VerseTiming | null = null;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (timings[mid].from <= ms) {
            found = timings[mid];
            low = mid + 1;
        } else high = mid - 1;
    }
    return found;
}

/** Index (from 0) of the word being recited, or -1. */
export function wordAt(timing: VerseTiming | null, ms: number): number {
    if (!timing) return -1;
    let index = -1;
    for (const [word, from] of timing.words) {
        if (from > ms) break;
        index = word - 1;
    }
    return index;
}

export interface VerseRange {
    from: number;
    to: number;
}

/** Where a repeated range starts and ends in the file, or null when it has no timings. */
export function rangeBounds(timings: VerseTiming[], range: VerseRange): { start: number; end: number } | null {
    const first = timings.find((t) => t.ayah === range.from);
    const last = timings.find((t) => t.ayah === range.to);
    return first && last && last.to > first.from ? { start: first.from, end: last.to } : null;
}

// ---- where the listener stopped ----

export interface ListenPlace {
    surah: number;
    ayah: number;
    /** Seconds into the file, good only for the same reciter. */
    at: number;
    duration: number;
    reciter: string;
    playlistId?: string;
    playlistName?: string;
}

const PLACE_KEY = "mq-listen-place";

export function parseListenPlace(raw: string | null): ListenPlace | null {
    try {
        const p = JSON.parse(raw ?? "null");
        const info = getSurah(Number(p?.surah));
        if (!info || typeof p.reciter !== "string") return null;
        const number = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
        return {
            surah: info.number,
            ayah: Math.min(info.ayahs, Math.max(1, Math.floor(number(p.ayah)) || 1)),
            at: number(p.at),
            duration: number(p.duration),
            reciter: p.reciter,
            ...(typeof p.playlistId === "string" && p.playlistId ? { playlistId: p.playlistId, playlistName: String(p.playlistName ?? "") } : {}),
        };
    } catch {
        return null;
    }
}

export function loadListenPlace(): ListenPlace | null {
    try {
        return parseListenPlace(localStorage.getItem(PLACE_KEY));
    } catch {
        return null;
    }
}

export function saveListenPlace(place: ListenPlace): void {
    try {
        localStorage.setItem(PLACE_KEY, JSON.stringify(place));
    } catch {
        /* storage blocked */
    }
}

/** "4:05", "1:02:09" */
export function clockText(seconds: number): string {
    const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
    const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export const SPEEDS = [0.75, 1, 1.25, 1.5] as const;
