import { describe, expect, it } from "vitest";
import { dayWidgetData } from "@/lib/day-widgets";
import { defaultSettings, type Place } from "@/lib/prayer";
import { JUZ, matchesSurah, surahsInJuz } from "@/lib/surah-find";
import { SURAHS, getSurah } from "@/lib/surah-list";

const houston = { name: "Houston", countryCode: "US", latitude: 29.76, longitude: -95.37, timeZone: "America/Chicago" } as Place;

describe("widget data", () => {
    const now = new Date("2026-12-19T20:00:00Z");
    it("covers yesterday and the coming weeks, in order", () => {
        const data = dayWidgetData(null, houston, defaultSettings("US"), now);
        expect(data.times).toHaveLength(32);
        expect(data.times[0].d).toBe("2026-12-18");
        const all = data.times.flatMap((r) => ["fajr", "dhuhr", "asr", "maghrib", "isha"].map((p) => (r.t as Record<string, number>)[p]));
        expect(all.every((ms, i) => i === 0 || ms > all[i - 1])).toBe(true);
        expect(data.plan).toBeNull();
    });
    it("works without a city and stays small", () => {
        const plan = { pace: 1 as const, prayers: ["fajr" as const], next: { surah: 18, ayah: 1 }, done: [] };
        const data = dayWidgetData(plan, null, defaultSettings(), now);
        expect(data.times).toEqual([]);
        expect(data.plan).toMatchObject({ title: "Al-Kahf, 1 to 4", day: "" });
        expect(JSON.stringify(dayWidgetData(plan, houston, defaultSettings("US"), now)).length).toBeLessThan(8000);
    });
});

describe("finding surahs", () => {
    it("lists the surahs of a juz", () => {
        expect(surahsInJuz(1)).toEqual([1, 2]);
        expect(surahsInJuz(2)).toEqual([2]);
        expect(surahsInJuz(30)).toHaveLength(37);
        expect(new Set(JUZ.flatMap((j) => surahsInJuz(j.number))).size).toBe(114);
        expect(surahsInJuz(14)).toEqual([15, 16]);
    });
    it("matches names, numbers and meanings", () => {
        expect(matchesSurah(getSurah(67)!, "mulk")).toBe(true);
        expect(SURAHS.filter((s) => matchesSurah(s, "67"))).toHaveLength(1);
    });
});
