import { describe, expect, it } from "vitest";
import { isNormalSpeechStop } from "@/components/ArabicAudioButton";
import { screenHeading } from "@/pages/Qibla";

describe("pronunciation button", () => {
    it("treats Chromium's cancel errors as normal stops", () => {
        expect(isNormalSpeechStop("interrupted")).toBe(true);
        expect(isNormalSpeechStop("canceled")).toBe(true);
        expect(isNormalSpeechStop("synthesis-failed")).toBe(false);
        expect(isNormalSpeechStop("language-unavailable")).toBe(false);
        expect(isNormalSpeechStop(undefined)).toBe(false);
    });
});

describe("Qibla compass in landscape", () => {
    it("portrait leaves the heading alone", () => {
        expect(screenHeading(123, 0)).toBe(123);
    });

    it("facing north with the phone turned counterclockwise (angle 90), the device top points west", () => {
        // Device top edge reads 270 (west) while the screen's top still faces north.
        expect(screenHeading(270, 90)).toBe(0);
    });

    it("turned clockwise (angle 270 or legacy -90) the other way round", () => {
        expect(screenHeading(90, 270)).toBe(0);
        expect(screenHeading(90, -90)).toBe(0);
        expect(screenHeading(10, 180)).toBe(190);
    });
});
