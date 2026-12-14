import { describe, expect, it } from "vitest";
import { isDue, localHour, wasSentToday } from "../workers/daily-delivery/src/schedule";

// 2026-12-14 15:05 UTC = 10:05 in New York, 20:05 in Karachi.
const now = new Date("2026-12-14T15:05:00Z");

describe("daily verse: who is due", () => {
    it("is due in the chosen hour", () => {
        expect(isDue(10, "America/New_York", null, now)).toBe(true);
    });

    it("catches up later the same day when the chosen hour was missed", () => {
        expect(isDue(7, "America/New_York", null, now)).toBe(true);
        // Last send was yesterday (local), so today's is still owed.
        expect(isDue(7, "America/New_York", "2026-12-13T12:05:00Z", now)).toBe(true);
    });

    it("is not due before the chosen hour", () => {
        expect(isDue(11, "America/New_York", null, now)).toBe(false);
        expect(isDue(21, "Asia/Karachi", null, now)).toBe(false);
    });

    it("never sends twice in one local day", () => {
        // Claimed at 07:05 New York time today.
        expect(isDue(7, "America/New_York", "2026-12-14T12:05:00Z", now)).toBe(false);
        // 04:30 UTC is still 13 Dec in New York, so today's is owed...
        expect(wasSentToday("2026-12-14T04:30:00Z", "America/New_York", now)).toBe(false);
        // ...but 09:30 Karachi time on 14 Dec is today there.
        expect(wasSentToday("2026-12-14T04:30:00Z", "Asia/Karachi", now)).toBe(true);
    });

    it("skips rows with a timezone it can't read", () => {
        expect(localHour("Not/AZone", now)).toBeNull();
        expect(isDue(0, "Not/AZone", null, now)).toBe(false);
    });

    it("treats an empty timezone as UTC", () => {
        expect(localHour("", now)).toBe(15);
        expect(isDue(15, "", null, now)).toBe(true);
    });
});
