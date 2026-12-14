import { describe, expect, it } from "vitest";
import { checkQuranQuotes, normalizeArabic, type QuranLookup, type VerseText } from "../functions/_lib/quran-quotes";
import base from "./fixtures/quran-verses.json";
import extra from "./fixtures/quran-verses-extra.json";

// Real Quran.com text (Uthmani + Imla'i). Extra: 94:5, 94:6 and the repeated refrain 55:13 = 55:16.
const VERSES = { ...(base as Record<string, VerseText>), ...(extra as Record<string, VerseText>) };

function fakeLookup(): QuranLookup {
    return {
        async verses(keys) {
            return new Map(keys.filter((k) => VERSES[k]).map((k) => [k, VERSES[k]]));
        },
        async search(query) {
            const words = query.split(" ");
            return Object.entries(VERSES)
                .map(([k, v]) => {
                    const verse = new Set(normalizeArabic(v.imlaei ?? v.uthmani).split(" "));
                    return [k, words.filter((w) => verse.has(normalizeArabic(w))).length] as const;
                })
                .filter(([, hits]) => hits >= Math.ceil(words.length / 2))
                .sort((a, b) => b[1] - a[1])
                .map(([k]) => k);
        },
    };
}

const statuses = (quotes: { kind: string; status: string }[]) => quotes.map((q) => `${q.kind}:${q.status}`);

describe("a genuine verse cited with the wrong number", () => {
    it("keeps 94:6 as written when it is cited as 94:5, and flags the citation", async () => {
        const text = `Allah ﷻ says: ${VERSES["94:6"].uthmani} (Quran 94:5)`;
        const r = await checkQuranQuotes(text, fakeLookup());
        // The Arabic must never be swapped for the cited verse (which starts with فَ).
        expect(r.text).toBe(text);
        expect(r.text).not.toContain(VERSES["94:5"].uthmani);
        expect(statuses(r.quotes)).toEqual(["arabic:verified", "reference:unverified"]);
        expect(r.quotes[0].reference).toBe("94:6");
        expect(r.quotes[1].note).toMatch(/is Quran 94:6, not 94:5/);
        expect(r.quotes.some((q) => q.status === "corrected")).toBe(false);
    });

    it("still verifies 94:5 and 94:6 when each is cited correctly", async () => {
        const text = `${VERSES["94:5"].uthmani} (Quran 94:5) ${VERSES["94:6"].uthmani} (Quran 94:6)`;
        const r = await checkQuranQuotes(text, fakeLookup());
        expect(r.text).toBe(text);
        expect(statuses(r.quotes)).toEqual(["arabic:verified", "reference:verified", "arabic:verified", "reference:verified"]);
    });

    it("does not rewrite or move a citation for a phrase that occurs in several places", async () => {
        const text = `${VERSES["55:13"].uthmani} (Quran 55:14)`;
        const r = await checkQuranQuotes(text, fakeLookup());
        expect(r.text).toBe(text);
        expect(statuses(r.quotes)).toEqual(["arabic:verified", "reference:unverified"]);
        expect(r.quotes[1].note).toMatch(/more than one place/);
    });

    it("says where an uncited repeated phrase occurs instead of picking one silently", async () => {
        const r = await checkQuranQuotes(VERSES["55:16"].uthmani, fakeLookup());
        expect(r.quotes).toHaveLength(1);
        expect(r.quotes[0]).toMatchObject({ kind: "arabic", status: "verified" });
        expect(r.quotes[0].note).toMatch(/more than one place in the Quran \(for example 55:1[36], 55:1[36]\)/);
    });

    it("does not corrupt a citation shared by two passages that match different verses", async () => {
        const kursi = "الله لا إله إلا هو الحي القيوم لا تأخذه سنة ولا نوم";
        const ikhlas = "قل هو الله أحد الله الصمد";
        const text = `${kursi} (Quran 2:256) ${ikhlas}`;
        const r = await checkQuranQuotes(text, fakeLookup());
        // Each passage on its own would move the citation; together they disagree, so it is flagged, not edited.
        expect(r.text).toBe(text);
        const ref = r.quotes.find((q) => q.kind === "reference")!;
        expect(ref.status).toBe("unverified");
    });
});

describe("hadith and du'a Arabic next to a Quran citation", () => {
    it("does not check a hadith against a Quran reference later in the paragraph", async () => {
        const text = "The Prophet ﷺ said: إنما الأعمال بالنيات وإنما لكل امرئ ما نوى (Sahih al-Bukhari 1). Allah ﷻ also says (Quran 1:2).";
        const r = await checkQuranQuotes(text, fakeLookup());
        expect(r.text).toBe(text);
        expect(statuses(r.quotes)).toEqual(["reference:verified"]);
    });

    it("does not pin a hadith on a Quran reference across a hadith citation", async () => {
        const text = "إنما الأعمال بالنيات وإنما لكل امرئ ما نوى, as narrated in Sahih Muslim 1907a, and see (Quran 1:2).";
        const r = await checkQuranQuotes(text, fakeLookup());
        expect(r.text).toBe(text);
        expect(statuses(r.quotes)).toEqual(["reference:verified"]);
    });

    it("never rewrites a du'a into Quran text because a Quran reference sits nearby", async () => {
        // Close to 112:1-2 (one word differs), but introduced as a du'a and not cited next to it.
        const text = "In his du'a he would say قل هو الله واحد الله الصمد and then explain it. Compare (Quran 112:1-2).";
        const r = await checkQuranQuotes(text, fakeLookup());
        expect(r.text).toBe(text);
        expect(r.quotes.some((q) => q.status === "corrected")).toBe(false);
    });

    it("still corrects a near-miss quote whose Quran citation follows it directly", async () => {
        const r = await checkQuranQuotes("Allah ﷻ says: قل هو الله واحد الله الصمد (Quran 112:1-2)", fakeLookup());
        expect(r.quotes[0]).toMatchObject({ kind: "arabic", status: "corrected", reference: "112:1-2" });
    });
});
