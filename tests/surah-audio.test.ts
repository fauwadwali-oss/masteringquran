import { describe, expect, it } from "vitest";
import { clockText, parseListenPlace, parseTimings, rangeBounds, timingAt, wordAt } from "@/lib/surah-audio";
import { parseDownloadId, sizeText } from "@/lib/downloads";

// Al-Ikhlas by Mishary Alafasy, as Quran.com returns it.
const RAW = [
    { verse_key: "112:1", timestamp_from: 120, timestamp_to: 2980, segments: [[1, 120, 430], [2, 430, 700], [3, 700, 1680], [4, 1680, 2915]] },
    { verse_key: "112:2", timestamp_from: 2980, timestamp_to: 5510, segments: [[1, 2915, 3965], [2, 3965, 5400], [3]] },
    { verse_key: "112:3", timestamp_from: 5510, timestamp_to: 8490, segments: null },
    { verse_key: "bad" },
];

describe("surah audio", () => {
    const timings = parseTimings(RAW);
    it("reads verse and word times and drops broken entries", () => {
        expect(timings.map((t) => [t.ayah, t.words.length])).toEqual([[1, 4], [2, 2], [3, 0]]);
        expect(parseTimings(undefined)).toEqual([]);
    });
    it("finds the verse and word being recited", () => {
        expect(timingAt(timings, 0)).toBeNull();
        expect(timingAt(timings, 2979)?.ayah).toBe(1);
        expect(timingAt(timings, 2980)?.ayah).toBe(2);
        expect(timingAt(timings, 99_999)?.ayah).toBe(3);
        expect(wordAt(timingAt(timings, 800), 800)).toBe(2);
        expect(wordAt(timingAt(timings, 6000), 6000)).toBe(-1);
        expect(wordAt(null, 0)).toBe(-1);
    });
    it("bounds a repeated range", () => {
        expect(rangeBounds(timings, { from: 2, to: 3 })).toEqual({ start: 2980, end: 8490 });
        expect(rangeBounds(timings, { from: 2, to: 9 })).toBeNull();
        expect(rangeBounds(timings, { from: 3, to: 1 })).toBeNull();
    });
    it("keeps a safe listening place", () => {
        expect(parseListenPlace('{"surah":67,"ayah":99,"at":12.5,"duration":400,"reciter":"7"}')).toEqual({ surah: 67, ayah: 30, at: 12.5, duration: 400, reciter: "7" });
        expect(parseListenPlace('{"surah":115,"reciter":"7"}')).toBeNull();
        expect(parseListenPlace("nope")).toBeNull();
        expect(parseListenPlace(null)).toBeNull();
    });
    it("writes times and sizes", () => {
        expect([clockText(245.9), clockText(3729), clockText(NaN)]).toEqual(["4:05", "1:02:09", "0:00"]);
        expect([sizeText(309_125), sizeText(7_107_428), sizeText(16_902_690), sizeText(1.72e9)]).toEqual(["309 KB", "7.1 MB", "17 MB", "1.7 GB"]);
    });
    it("accepts only known reciters and surahs as download ids", () => {
        expect(parseDownloadId("7-67")).toEqual({ reciter: "7", surah: 67 });
        for (const bad of ["7-115", "999-1", "../7-67", "7-67.mp3"]) expect(parseDownloadId(bad)).toBeNull();
    });
});
