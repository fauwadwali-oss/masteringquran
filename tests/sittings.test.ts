import { describe, expect, it } from "vitest";
import { PAGE_STARTS } from "@/lib/mushaf-pages";
import { defaultSettings, type Place } from "@/lib/prayer";
import { currentPortion, doneOn, finishEstimate, finishPortion, finishSitting, followingPortion, nextSitting, openSitting, paceSummary, pageOf, parsePlan, portionDetail, portionFrom, portionTitle, reachVerse, sittingDay, verseFromGlobal, type SittingPlan } from "@/lib/sittings";
import { skyFor, sunAltitude } from "@/lib/sky";

const houston: Place = { name: "Houston", region: "Texas", countryCode: "US", latitude: 29.7604, longitude: -95.3698, timeZone: "America/Chicago" };
const us = defaultSettings("US");
const plan = (over: Partial<SittingPlan> = {}): SittingPlan => ({ pace: 1, prayers: ["fajr", "dhuhr", "asr", "maghrib", "isha"], next: { surah: 18, ayah: 46 }, done: [], ...over });

describe("pages", () => {
    it("has 604 rising page starts and finds a verse's page", () => {
        expect(PAGE_STARTS).toHaveLength(604);
        expect(PAGE_STARTS.every((n, i) => i === 0 || n > PAGE_STARTS[i - 1])).toBe(true);
        expect([pageOf({ surah: 1, ayah: 1 }), pageOf({ surah: 18, ayah: 45 }), pageOf({ surah: 18, ayah: 46 }), pageOf({ surah: 114, ayah: 6 })]).toEqual([1, 298, 299, 604]);
        expect(verseFromGlobal(6236)).toEqual({ surah: 114, ayah: 6 });
    });
});

describe("portions", () => {
    it("ends at the end of the page and names it", () => {
        const p = currentPortion(plan());
        expect(p.to).toEqual({ surah: 18, ayah: 53 });
        expect([portionTitle(p), portionDetail(p)]).toEqual(["Al-Kahf, 46 to 53", "Page 299 · 8 verses"]);
        expect(followingPortion(plan()).from).toEqual({ surah: 18, ayah: 54 });
    });
    it("covers the whole Quran with no gap or overlap at every pace", () => {
        for (const pace of ["verses", 1, 2, 4] as const) {
            let p = plan({ pace, next: { surah: 1, ayah: 1 } });
            let total = 0;
            let count = 0;
            do {
                total += currentPortion(p).verses;
                count++;
                p = finishPortion(p, "d", null);
            } while (!(p.next.surah === 1 && p.next.ayah === 1));
            expect(total).toBe(6236);
            if (pace !== "verses") expect(count).toBe(604 / pace);
        }
    });
    it("never leaves one or two verses of a surah behind", () => {
        expect(portionFrom({ surah: 1, ayah: 1 }, "verses").to).toEqual({ surah: 1, ayah: 7 });
    });
    it("estimates the finish date", () => {
        const e = finishEstimate(1, 5, { surah: 1, ayah: 1 }, new Date(2026, 11, 19))!;
        expect([e.days, e.date.getFullYear(), e.date.getMonth() + 1, e.date.getDate()]).toEqual([121, 2027, 4, 18]);
        expect(finishEstimate("verses", 5, { surah: 1, ayah: 1 })).toBeNull();
    });
});

describe("the day", () => {
    it("turns at Fajr, so reading after midnight belongs to Isha", () => {
        const late = sittingDay(houston, us, new Date("2026-12-20T07:30:00Z")); // 1:30 AM in Houston
        expect([late.key, late.current]).toEqual(["2026-12-19", "isha"]);
        const noon = sittingDay(houston, us, new Date("2026-12-19T20:25:00Z"));
        expect([noon.key, noon.current]).toEqual(["2026-12-19", "dhuhr"]);
    });
    it("opens only chosen prayers", () => {
        const p = plan({ prayers: ["dhuhr", "isha"] });
        expect([openSitting(p, "fajr"), openSitting(p, "asr"), nextSitting(p, "asr"), nextSitting(p, "isha")]).toEqual([null, "dhuhr", "isha", null]);
    });
    it("marks a sitting once, moves the place, and waits when one is missed", () => {
        const a = finishPortion(plan(), "2026-12-19", "dhuhr");
        expect([a.next, a.done]).toEqual([{ surah: 18, ayah: 54 }, ["dhuhr"]]);
        const b = finishPortion(a, "2026-12-19", "dhuhr");
        expect([b.next, b.done]).toEqual([{ surah: 18, ayah: 62 }, ["dhuhr"]]);
        expect(doneOn(b, "2026-12-20")).toEqual([]);
        expect(currentPortion(b).from).toEqual({ surah: 18, ayah: 62 });
    });
    it("remembers the place inside the portion and clears it when finished", () => {
        const p = reachVerse(plan(), { surah: 18, ayah: 50 });
        expect(p.at).toEqual({ surah: 18, ayah: 50 });
        expect(reachVerse(p, { surah: 2, ayah: 1 }).at).toEqual({ surah: 18, ayah: 50 });
        expect(finishPortion(p, "d", "asr").at).toBeUndefined();
    });
    it("rejects damaged saved plans", () => {
        expect(parsePlan("{")).toBeNull();
        expect(parsePlan(JSON.stringify(plan({ next: { surah: 115, ayah: 1 } })))).toBeNull();
        expect(parsePlan(JSON.stringify(plan({ prayers: [] })))).toBeNull();
        expect(parsePlan(JSON.stringify(plan()))).toEqual(plan());
    });
});

describe("the sky", () => {
    it("follows the real sun", () => {
        const { times } = sittingDay(houston, us, new Date("2026-12-19T20:00:00Z"));
        expect(sunAltitude(times.dhuhr, times.dhuhr, 29.76)).toBeCloseTo(36.8, 0);
        expect(Math.abs(sunAltitude(times.sunrise, times.dhuhr, 29.76))).toBeLessThan(1.6);
        expect(Math.abs(sunAltitude(times.maghrib, times.dhuhr, 29.76))).toBeLessThan(1.6);
        expect([skyFor(30, true).night, skyFor(-12, false).night, skyFor(-12, false).stars]).toEqual([false, true, true]);
        for (let a = -60; a <= 90; a += 3) expect(skyFor(a, a % 2 === 0).background).not.toContain("NaN");
    });
});

describe("text on the sky", () => {
    const lum = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    it("stays readable at every height of the sun", () => {
        const poor: string[] = [];
        for (const before of [true, false])
            for (let a = -20; a <= 20; a += 0.1) {
                if (a > 0.6 && a < 1.2) continue; // about three minutes, while the sky brightens
                const sky = skyFor(a, before);
                const tops = [...(sky.background.match(/rgb\([^)]+\)/g) ?? [])].slice(0, 2).map((c) => (c.match(/\d+/g) ?? []).map(Number));
                for (const bg of tops) {
                    const c = contrast(sky.lightText ? [240, 240, 244] : [39, 72, 85], bg);
                    if (c < 4.5) poor.push(`${a.toFixed(1)} ${before} ${c.toFixed(2)}`);
                }
            }
        expect(poor).toEqual([]);
    });
});

describe("finishing a portion left open", () => {
    const plan: SittingPlan = { pace: 1, prayers: ["fajr", "isha"], next: { surah: 18, ayah: 46 }, day: "2026-12-19", done: ["fajr"] };
    const next = { surah: 18, ayah: 54 };
    it("counts for the Isha it was opened in, not the new day's Fajr", () => {
        const r = finishSitting(plan, { day: "2026-12-19", prayer: "isha" }, { day: "2026-12-20", prayer: "fajr" });
        expect(r.prayer).toBe("isha");
        expect(r.plan.next).toEqual(next);
        expect(doneOn(r.plan, "2026-12-20")).toEqual([]);
        expect(doneOn(r.plan, "2026-12-19")).toEqual(["fajr", "isha"]);
    });
    it("keeps readings already marked on a newer day", () => {
        const r = finishSitting({ ...plan, day: "2026-12-20" }, { day: "2026-12-19", prayer: "isha" }, { day: "2026-12-20", prayer: "fajr" });
        expect(doneOn(r.plan, "2026-12-20")).toEqual(["fajr"]);
        expect(r.plan.next).toEqual(next);
    });
    it("uses the prayer that has since come in when none was open", () => {
        const r = finishSitting({ ...plan, done: [] }, { day: "2026-12-19", prayer: null }, { day: "2026-12-19", prayer: "fajr" });
        expect(doneOn(r.plan, "2026-12-19")).toEqual(["fajr"]);
    });
});

describe("paceSummary", () => {
    it("names the amount and how often", () => {
        expect(paceSummary(plan())).toBe("1 page after each of 5 prayers");
        expect(paceSummary(plan({ pace: 2, prayers: ["fajr", "isha"] }))).toBe("2 pages after each of 2 prayers");
        expect(paceSummary(plan({ pace: "verses", prayers: ["isha"] }))).toBe("A few verses after one prayer");
    });
});
