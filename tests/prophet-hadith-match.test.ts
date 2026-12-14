import { describe, expect, it } from "vitest";
import { findTermMatches, mentionsProphet } from "@/components/ProphetHadithBrowser";
import { HADITH_NARRATOR_EXCLUSIONS, PROPHET_HADITH_TERMS } from "@/lib/content/prophets";

const T = PROPHET_HADITH_TERMS;
const mentions = (id: string, text: string) => mentionsProphet(text, T[id], id, HADITH_NARRATOR_EXCLUSIONS[id] ?? []);

describe("prophet hadith matching", () => {
    it("matches whole words only", () => {
        // Phrases of the kind that substring matching attached to Hud and Lut.
        expect(mentions("hud", "Narrated Abu Sa`id Al-Khudri: at Al-Hudaibiya")).toBe(false);
        expect(mentions("lut", "the absolute solution, then he gave the salute")).toBe(false);
        expect(mentions("hud", "the people of 'Ad were destroyed by the west wind")).toBe(true);
        expect(mentions("hud", "the people of `Ad were destroyed")).toBe(true);
        expect(mentions("lut", "the people of Lut")).toBe(true);
    });

    it("is case-aware for single names", () => {
        expect(mentions("ayyub", "the Prophet Job was bathing")).toBe(true);
        expect(mentions("ayyub", "a job well done")).toBe(false);
    });

    it("keeps the False Messiah (Ad-Dajjal) out of Jesus's hadith", () => {
        expect(mentions("isa", "seek refuge from the afflictions of the imposter- Messiah, and from the affliction of life")).toBe(false);
        expect(mentions("isa", 'said, "Neither Messiah (Ad-Dajjal) nor plague will enter Medina"')).toBe(false);
        expect(mentions("isa", "the False Messiah will come")).toBe(false);
        expect(mentions("isa", 'It was said, "Messiah, the son of Mary."')).toBe(true);
        // A Dajjal hadith that also names Jesus still belongs under Jesus.
        expect(mentions("isa", "Messiah, Ad-Dajjal. Then Jesus, son of Mary, will descend")).toBe(true);
    });

    it("leaves out narrators who share a prophet's name", () => {
        expect(mentions("salih", "Narrated Abu Salih Az-Zaiyat")).toBe(false);
        expect(mentions("salih", "on the authority of Mu'awiya b. Salih with the same chain")).toBe(false);
        expect(mentions("salih", "the she-camel of the Prophet Salih")).toBe(true);
        expect(mentions("ayyub", "Abu Ayyub al-Ansari reported")).toBe(false);
        expect(mentions("idris", 'said, "Abu Idris Al-Khaulani')).toBe(false);
        expect(mentions("ismail", "The sub narrator Isma`il said")).toBe(false);
        expect(mentions("musa", "Narrated Abu Musa: The Prophet said")).toBe(false);
        expect(mentions("musa", "Allah gave Moses superiority")).toBe(true);
    });

    it("returns highlight ranges on the original text", () => {
        const text = "I met Adam, Idris, Moses";
        expect(findTermMatches(text, ["Idris"], "idris").map((m) => text.slice(m.start, m.end))).toEqual(["Idris"]);
    });
});
