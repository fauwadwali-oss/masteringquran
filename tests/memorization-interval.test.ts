import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { intervalDays, nextConfidence, type MemorizationEntry } from "@/lib/queries/memorization";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 14, 12);

type Prev = Pick<MemorizationEntry, "status" | "confidence" | "next_review_at">;
const memorized = (confidence: number, dueInDays: number): Prev => ({
    status: "memorized",
    confidence,
    next_review_at: new Date(NOW + dueInDays * DAY).toISOString(),
});

describe("hifz spaced repetition", () => {
    it("first 'Memorized' schedules 14 days", () => {
        expect(intervalDays(nextConfidence(null, "memorized", NOW))).toBe(14);
        expect(intervalDays(nextConfidence({ status: "learning", confidence: 1, next_review_at: null }, "memorized", NOW))).toBe(14);
    });

    it("each review on time moves the gap 14 -> 30 -> 90 and stops at 90", () => {
        let c = nextConfidence(null, "memorized", NOW);
        const gaps = [intervalDays(c)];
        for (let i = 0; i < 3; i++) {
            c = nextConfidence(memorized(c, 0), "memorized", NOW);
            gaps.push(intervalDays(c));
        }
        expect(gaps).toEqual([14, 30, 90, 90]);
    });

    it("a review a few hours early still counts, a repeat tap days early does not skip ahead", () => {
        expect(intervalDays(nextConfidence(memorized(3, 0.5), "memorized", NOW))).toBe(30);
        expect(intervalDays(nextConfidence(memorized(3, 13), "memorized", NOW))).toBe(14);
        expect(intervalDays(nextConfidence(memorized(4, 20), "memorized", NOW))).toBe(30);
    });

    it("a due-for-review entry advances; going back to learning resets", () => {
        expect(intervalDays(nextConfidence({ status: "review_due", confidence: 3, next_review_at: null }, "memorized", NOW))).toBe(30);
        expect(nextConfidence(memorized(5, 0), "learning", NOW)).toBe(1);
        expect(nextConfidence(memorized(5, 0), "new", NOW)).toBe(0);
    });
});
