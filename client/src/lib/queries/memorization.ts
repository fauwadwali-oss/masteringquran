import { supabase } from "@/lib/supabase";

export type MemorizationStatus = "new" | "learning" | "memorized" | "review_due";

export interface MemorizationEntry {
    id: string;
    user_id: string;
    verse_key: string;
    surah: number;
    ayah: number;
    status: MemorizationStatus;
    confidence: number;
    last_reviewed_at: string | null;
    next_review_at: string | null;
    created_at: string;
    updated_at: string;
}

/**
 * Simple SM-2-inspired spaced repetition.
 * confidence 0 → 1 day, 1 → 3 days, 2 → 7 days, 3 → 14 days, 4 → 30 days, 5 → 90 days.
 */
const INTERVALS_DAYS = [1, 3, 7, 14, 30, 90];

const DAY_MS = 24 * 60 * 60 * 1000;
/** A review this close to its due date still counts as on time. */
const EARLY_REVIEW_GRACE_MS = DAY_MS;
const MEMORIZED_START = 3; // 14 days
const MAX_CONFIDENCE = INTERVALS_DAYS.length - 1;

export function intervalDays(confidence: number): number {
    const c = Math.max(0, Math.min(MAX_CONFIDENCE, Math.round(confidence)));
    return INTERVALS_DAYS[c];
}

function nextReview(confidence: number, now: number = Date.now()): string {
    return new Date(now + intervalDays(confidence) * DAY_MS).toISOString();
}

/**
 * The confidence to store when a verse is marked with `status`, given what was
 * stored before. Marking "Memorized" first schedules a review in 14 days. Marking
 * it "Memorized" again once that review is due (a successful review) moves it up
 * one step: 14 → 30 → 90 days. Marking it again before it is due keeps the same
 * gap, so tapping the button twice in a row doesn't skip ahead.
 */
export function nextConfidence(
    prev: Pick<MemorizationEntry, "status" | "confidence" | "next_review_at"> | null,
    status: MemorizationStatus,
    now: number = Date.now(),
): number {
    if (status === "learning") return 1;
    if (status !== "memorized") return 0;
    if (!prev || (prev.status !== "memorized" && prev.status !== "review_due")) return MEMORIZED_START;
    const current = Math.max(MEMORIZED_START, Math.min(MAX_CONFIDENCE, Math.round(prev.confidence ?? MEMORIZED_START)));
    const dueAt = prev.next_review_at ? new Date(prev.next_review_at).getTime() : NaN;
    const due = prev.status === "review_due" || !isFinite(dueAt) || dueAt - EARLY_REVIEW_GRACE_MS <= now;
    return due ? Math.min(MAX_CONFIDENCE, current + 1) : current;
}

export async function setStatus(
    userId: string,
    surah: number,
    ayah: number,
    status: MemorizationStatus,
    confidence?: number,
    /** The entry as last read. Omit it and it is fetched, so the interval can build on it. */
    prev?: MemorizationEntry | null,
): Promise<MemorizationEntry> {
    const verse_key = `${surah}:${ayah}`;
    const now = new Date().toISOString();
    let conf = confidence;
    if (conf === undefined) {
        const before = prev === undefined && status === "memorized" ? await getEntry(userId, verse_key) : prev ?? null;
        conf = nextConfidence(before, status);
    }
    const row = {
        user_id: userId,
        verse_key,
        surah,
        ayah,
        status,
        confidence: conf,
        last_reviewed_at: now,
        next_review_at: status === "memorized" ? nextReview(conf) : null,
        updated_at: now,
    };
    const { data, error } = await supabase
        .from("mq_memorization")
        .upsert(row, { onConflict: "user_id,verse_key" })
        .select()
        .single();
    if (error) throw error;
    return data as MemorizationEntry;
}

export async function getEntry(userId: string, verseKey: string): Promise<MemorizationEntry | null> {
    const { data, error } = await supabase
        .from("mq_memorization")
        .select("*")
        .eq("user_id", userId)
        .eq("verse_key", verseKey)
        .maybeSingle();
    if (error) throw error;
    return (data as MemorizationEntry) ?? null;
}

export async function listByStatus(userId: string, status: MemorizationStatus): Promise<MemorizationEntry[]> {
    const { data, error } = await supabase
        .from("mq_memorization")
        .select("*")
        .eq("user_id", userId)
        .eq("status", status)
        .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data as MemorizationEntry[]) ?? [];
}

export async function getDueForReview(userId: string): Promise<MemorizationEntry[]> {
    const { data, error } = await supabase
        .from("mq_memorization")
        .select("*")
        .eq("user_id", userId)
        .eq("status", "memorized")
        .lte("next_review_at", new Date().toISOString())
        .order("next_review_at", { ascending: true });
    if (error) throw error;
    return (data as MemorizationEntry[]) ?? [];
}

export async function listAll(userId: string): Promise<MemorizationEntry[]> {
    const { data, error } = await supabase
        .from("mq_memorization")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data as MemorizationEntry[]) ?? [];
}

export async function removeEntry(userId: string, verseKey: string): Promise<void> {
    const { error } = await supabase
        .from("mq_memorization")
        .delete()
        .eq("user_id", userId)
        .eq("verse_key", verseKey);
    if (error) throw error;
}
