import { describe, expect, it } from "vitest";
import { checkHadithCitations, findHadithCitations } from "../functions/_lib/hadith-check";

describe("Ask Wali hadith citation check", () => {
    it("reads the canonical names and common spellings", () => {
        const c = findHadithCitations("(Sahih al-Bukhari 1) (Sahih Muslim 1907a) (Jami’ at-Tirmidhi 3391) (Abu Dawud no. 4607) (Bukhari #6018) every Muslim 5 times");
        expect(c.map((x) => `${x.collection}:${x.number}`)).toEqual(["bukhari:1", "muslim:1907a", "tirmidhi:3391", "abudawud:4607", "bukhari:6018"]);
    });

    it("verifies citations a tool returned and flags the rest as not checked", () => {
        const r = checkHadithCitations(
            "Intentions matter (Sahih Muslim 1907). Also (Sahih al-Bukhari 9999) and (Sunan Abi Dawud 12), and again Sahih Muslim 1907.",
            ["Sahih Muslim 1907a", "Sahih al-Bukhari 1"],
        );
        expect(r.map((x) => [x.reference, x.status])).toEqual([
            ["Sahih Muslim 1907", "verified"],
            ["Sahih al-Bukhari 9999", "unverified"],
            ["Sunan Abi Dawud 12", "unverified"],
        ]);
        expect(r[1].note).toMatch(/^Not checked/);
    });

    it("says when a number does not exist in a collection the tools already loaded", () => {
        const bukhari = [{ hadithnumber: 1, text: "x" }, { hadithnumber: 2, text: "y" }];
        const r = checkHadithCitations("(Sahih al-Bukhari 2) and (Sahih al-Bukhari 99999)", [], new Map([["bukhari", bukhari]]));
        expect(r.map((x) => x.status)).toEqual(["unverified", "unverified"]);
        expect(r[0].note).toMatch(/^Not checked/);
        expect(r[1].note).toMatch(/has no hadith numbered 99999/);
    });

    it("does not treat a different suffix as the same hadith", () => {
        const r = checkHadithCitations("(Sahih Muslim 1907b)", ["Sahih Muslim 1907a"]);
        expect(r[0].status).toBe("unverified");
    });
});
