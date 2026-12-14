import { describe, expect, it } from "vitest";
import { getPlanById } from "@/lib/plans";
import { SURAHS } from "../functions/_lib/quran-surahs";

const next = (key: string) => {
    const [s, a] = key.split(":").map(Number);
    return a < SURAHS[s - 1][1] ? `${s}:${a + 1}` : `${s + 1}:1`;
};

describe("reading plans", () => {
    it("'First half in 7 days' covers 1:1 to 18:74 (end of Juz 15) with no gaps", () => {
        const days = getPlanById("7-day-half")!.days;
        expect(days).toHaveLength(7);
        const ranges = days.map((d) => (d.kind === "range" ? d : null));
        expect(ranges[0]!.from).toBe("1:1");
        expect(ranges[6]!.to).toBe("18:74");
        for (let i = 1; i < 7; i++) expect(ranges[i]!.from).toBe(next(ranges[i - 1]!.to));
    });

    it("the 60 short surahs plan runs from Ar-Rahman (55) to An-Nas (114)", () => {
        const plan = getPlanById("short-surahs-60")!;
        const surahs = plan.days.map((d) => (d.kind === "surah" ? d.surah : 0));
        expect(surahs[0]).toBe(55);
        expect(surahs.at(-1)).toBe(114);
        expect(plan.days).toHaveLength(60);
        expect(plan.name).not.toMatch(/Juz 30 \+ 29/);
    });
});
