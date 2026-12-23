// "A little after each prayer": the reader's pace, their place, and which portions are read today.
// Everything is kept on the device and works offline. A missed portion is never skipped or piled
// up: the place simply waits, and the next portion starts from it.
import { PAGE_STARTS } from "@/lib/mushaf-pages";
import { SURAHS, getSurah, globalAyahNumber } from "@/lib/surah-list";
import { addDays, timesFor, ymdInZone, type DayTimes, type Place, type PrayerSettings } from "@/lib/prayer";

export const SITTING_PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type SittingPrayer = (typeof SITTING_PRAYERS)[number];
/** "verses" is a few verses at a time; numbers are mushaf pages. */
export type Pace = "verses" | 1 | 2 | 4;
export const PACES: readonly Pace[] = ["verses", 1, 2, 4];
const FEW_VERSES = 5;
const TOTAL_VERSES = 6236;

export interface VerseRef {
    surah: number;
    ayah: number;
}

export interface SittingPlan {
    pace: Pace;
    prayers: SittingPrayer[];
    /** First verse of the next portion. */
    next: VerseRef;
    /** Furthest verse reached inside that portion, when it was left partway. */
    at?: VerseRef;
    /** The reading day (it runs from Fajr to Fajr) and the prayers whose portion was read in it. */
    day?: string;
    done: SittingPrayer[];
}

export interface Portion {
    from: VerseRef;
    to: VerseRef;
    verses: number;
    firstPage: number;
    lastPage: number;
}

export function verseFromGlobal(n: number): VerseRef {
    let left = Math.min(Math.max(1, n), TOTAL_VERSES);
    for (const s of SURAHS) {
        if (left <= s.ayahs) return { surah: s.number, ayah: left };
        left -= s.ayahs;
    }
    return { surah: 114, ayah: 6 };
}

export const isVerse = (v: unknown): v is VerseRef => {
    const ref = v as VerseRef | null | undefined;
    const surah = ref && Number.isInteger(ref.surah) ? getSurah(ref.surah) : undefined;
    return Boolean(surah && Number.isInteger(ref!.ayah) && ref!.ayah >= 1 && ref!.ayah <= surah.ayahs);
};

const globalOf = (v: VerseRef) => globalAyahNumber(v.surah, v.ayah);

/** Mushaf page (1 to 604) a verse is on. */
export function pageOf(v: VerseRef): number {
    const n = globalOf(v);
    let low = 0;
    let high = PAGE_STARTS.length - 1;
    while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (PAGE_STARTS[mid] <= n) low = mid;
        else high = mid - 1;
    }
    return low + 1;
}

const pageStart = (page: number) => PAGE_STARTS[page - 1] ?? TOTAL_VERSES + 1;

export function portionFrom(from: VerseRef, pace: Pace): Portion {
    const start = globalOf(from);
    let end: number;
    if (pace === "verses") {
        const surahEnd = globalAyahNumber(from.surah, getSurah(from.surah)!.ayahs);
        end = Math.min(start + FEW_VERSES - 1, surahEnd);
        // Don't leave one or two verses of a surah behind.
        if (surahEnd - end <= 2) end = surahEnd;
    } else {
        end = pageStart(pageOf(from) + pace) - 1;
    }
    const to = verseFromGlobal(end);
    return { from, to, verses: end - start + 1, firstPage: pageOf(from), lastPage: pageOf(to) };
}

export const currentPortion = (plan: SittingPlan) => portionFrom(plan.next, plan.pace);

const after = (v: VerseRef): VerseRef => {
    const n = globalOf(v);
    return n >= TOTAL_VERSES ? { surah: 1, ayah: 1 } : verseFromGlobal(n + 1);
};

/** The portion after this one (after the last verse of the Quran it begins again). */
export const followingPortion = (plan: SittingPlan) => portionFrom(after(currentPortion(plan).to), plan.pace);

const name = (surah: number) => getSurah(surah)?.englishName ?? "";
/** "Al-Kahf, 46 to 53", or "Al-Kahf 110 to Maryam 11" across surahs. */
export function portionTitle({ from, to }: Portion): string {
    if (from.surah !== to.surah) return `${name(from.surah)} ${from.ayah} to ${name(to.surah)} ${to.ayah}`;
    if (from.ayah === 1 && to.ayah === getSurah(to.surah)?.ayahs) return name(from.surah);
    return from.ayah === to.ayah ? `${name(from.surah)}, ${from.ayah}` : `${name(from.surah)}, ${from.ayah} to ${to.ayah}`;
}
/** "Page 299 · 8 verses" */
export function portionDetail(p: Portion): string {
    const pages = p.firstPage === p.lastPage ? `Page ${p.firstPage}` : `Pages ${p.firstPage} to ${p.lastPage}`;
    return `${pages} · ${p.verses} ${p.verses === 1 ? "verse" : "verses"}`;
}

/** "1 page after each of 5 prayers" */
export function paceSummary({ pace, prayers }: SittingPlan): string {
    const amount = pace === "verses" ? "A few verses" : `${pace} ${pace === 1 ? "page" : "pages"}`;
    return prayers.length === 1 ? `${amount} after one prayer` : `${amount} after each of ${prayers.length} prayers`;
}

/** Days to finish from a verse, and the date of the last day. Null for "a few verses". */
export function finishEstimate(pace: Pace, prayers: number, from: VerseRef, today = new Date()): { days: number; date: Date } | null {
    if (pace === "verses" || prayers < 1) return null;
    const days = Math.ceil((604 - pageOf(from) + 1) / (pace * prayers));
    return { days, date: new Date(today.getFullYear(), today.getMonth(), today.getDate() + days - 1) };
}

// ---- the day ----

export interface SittingDay {
    /** "2026-12-19". The day turns at Fajr, so reading after midnight still belongs to Isha. */
    key: string;
    times: DayTimes;
    /** The prayer whose sitting is open now, among all five. */
    current: SittingPrayer;
}

export function sittingDay(place: Place, settings: PrayerSettings, now = new Date()): SittingDay {
    let ymd = ymdInZone(now, place.timeZone);
    let times = timesFor(place, settings, ymd);
    if (now < times.fajr) {
        ymd = addDays(ymd, -1);
        times = timesFor(place, settings, ymd);
    }
    const passed = SITTING_PRAYERS.filter((p) => times[p] <= now);
    return { key: ymd.map((n) => String(n).padStart(2, "0")).join("-"), times, current: passed[passed.length - 1] ?? "fajr" };
}

/** Without a city there are no prayer times, so the day is the calendar day on this device. */
export const localDayKey = (now = new Date()) =>
    [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

export const doneOn = (plan: SittingPlan, dayKey: string): SittingPrayer[] => (plan.day === dayKey ? plan.done : []);

/** The chosen prayer whose sitting is open: the latest chosen one that has come in. Null before the first. */
export function openSitting(plan: SittingPlan, current: SittingPrayer): SittingPrayer | null {
    const upTo = SITTING_PRAYERS.indexOf(current);
    return [...SITTING_PRAYERS].filter((p, i) => i <= upTo && plan.prayers.includes(p)).pop() ?? null;
}

/** The next chosen prayer after the current one today, or null when today has none left. */
export function nextSitting(plan: SittingPlan, current: SittingPrayer): SittingPrayer | null {
    const from = SITTING_PRAYERS.indexOf(current);
    return SITTING_PRAYERS.find((p, i) => i > from && plan.prayers.includes(p)) ?? null;
}

/** Moves the place past the current portion and marks the sitting, if one was open and unread. */
export function finishPortion(plan: SittingPlan, dayKey: string, sitting: SittingPrayer | null): SittingPlan {
    const done = doneOn(plan, dayKey);
    return {
        pace: plan.pace,
        prayers: plan.prayers,
        next: after(currentPortion(plan).to),
        day: dayKey,
        done: sitting && !done.includes(sitting) ? [...done, sitting] : done,
    };
}

/**
 * Finishes a portion for the sitting it was opened in. One opened after Isha and finished past Fajr
 * counts for that Isha, never for the new day.
 */
export function finishSitting(
    plan: SittingPlan,
    opened: { day: string; prayer: SittingPrayer | null },
    now: { day: string; prayer: SittingPrayer | null },
): { plan: SittingPlan; prayer: SittingPrayer | null } {
    const prayer = opened.day === now.day ? (opened.prayer ?? now.prayer) : opened.prayer;
    // A newer day already has readings marked: keep them, and only move the place.
    if (plan.day && plan.day > opened.day) return { plan: finishPortion(plan, plan.day, null), prayer };
    return { plan: finishPortion(plan, opened.day, prayer), prayer };
}

/** Remembers how far into the portion the reader got. Verses outside it are ignored. */
export function reachVerse(plan: SittingPlan, v: VerseRef): SittingPlan {
    const p = currentPortion(plan);
    const n = globalOf(v);
    return n < globalOf(p.from) || n > globalOf(p.to) ? plan : { ...plan, at: v };
}

// ---- storage ----

const PLAN_KEY = "mq-sitting-plan";
const PLACE_KEY = "mq-reading-place";
// When storage is blocked or full, the app still works until it is closed.
const memory: Record<string, string> = {};

export function parsePlan(raw: string | null): SittingPlan | null {
    try {
        const p = JSON.parse(raw ?? "null") as Partial<SittingPlan> | null;
        if (!p || !PACES.includes(p.pace as Pace) || !isVerse(p.next)) return null;
        const prayers = SITTING_PRAYERS.filter((x) => p.prayers?.includes(x));
        if (!prayers.length) return null;
        return {
            pace: p.pace as Pace,
            prayers,
            next: p.next,
            ...(isVerse(p.at) ? { at: p.at } : {}),
            ...(typeof p.day === "string" ? { day: p.day } : {}),
            done: SITTING_PRAYERS.filter((x) => p.done?.includes(x)),
        };
    } catch {
        return null;
    }
}

const read = (key: string) => {
    try {
        return memory[key] ?? localStorage.getItem(key);
    } catch {
        return memory[key] ?? null;
    }
};
const write = (key: string, value: unknown) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        delete memory[key];
    } catch {
        memory[key] = JSON.stringify(value);
    }
};

export const loadPlan = () => parsePlan(read(PLAN_KEY));
export const savePlan = (p: SittingPlan) => write(PLAN_KEY, p);

/** The exact verse last read anywhere in the app, or the last surah saved by earlier versions. */
export function loadReadingPlace(): VerseRef | null {
    try {
        const v = JSON.parse(read(PLACE_KEY) ?? "null");
        if (isVerse(v)) return v;
    } catch {
        /* fall through to the older value */
    }
    const surah = Number(read("lastViewedSurah"));
    return getSurah(surah) ? { surah, ayah: 1 } : null;
}
export function saveReadingPlace(v: VerseRef): void {
    if (!isVerse(v)) return;
    write(PLACE_KEY, { surah: v.surah, ayah: v.ayah });
    try {
        localStorage.setItem("lastViewedSurah", String(v.surah));
    } catch {
        /* storage blocked */
    }
}
