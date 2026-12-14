import { describe, expect, it } from "vitest";
import { ruleKey, tokenize } from "@/components/TajweedText";
import fixture from "./fixtures/tajweed-nested.json";

// Captured from https://api.quran.com/api/v4/quran/verses/uthmani_tajweed (Dec 2026).
const TAJWEED = fixture as Record<string, string>;
const visible = (html: string) => tokenize(html).map((t) => t.text).join("");
const stripTags = (html: string) => html.replace(/<[^>]*>/g, "");

describe("tajweed markup", () => {
    it("never shows tag text, even when Quran.com nests rules", () => {
        for (const key of ["2:190", "2:195", "2:278", "1:1"]) {
            const tokens = tokenize(TAJWEED[key]);
            for (const t of tokens) expect(t.text).not.toMatch(/[<>]|tajweed|class=/);
            // Every letter is kept, in order.
            expect(visible(TAJWEED[key])).toBe(stripTags(TAJWEED[key]));
        }
    });

    it("colours nested text by the innermost rule and resumes the outer one after it", () => {
        // 2:190: تَعْتَد<madda_obligatory>ُوٓ<slnt>اْ</slnt>‌ۚ</madda_obligatory>
        const tokens = tokenize(TAJWEED["2:190"]);
        const i = tokens.findIndex((t) => t.rule === "madda_obligatory");
        expect(tokens[i + 1]).toMatchObject({ type: "tajweed", rule: "slnt", text: "اْ" });
        expect(tokens[i + 2]).toMatchObject({ type: "tajweed", rule: "madda_obligatory" });
        expect(tokens[tokens.length - 1]).toMatchObject({ type: "end", text: "١٩٠" });
    });

    it("accepts Quran.com's idgham_wo_ghunnah and the old idgham_no_ghunnah name", () => {
        expect(ruleKey("idgham_wo_ghunnah")).toBe("idgham_wo_ghunnah");
        expect(ruleKey("idgham_no_ghunnah")).toBe("idgham_wo_ghunnah");
        expect(tokenize('<tajweed class="idgham_no_ghunnah">مْ</tajweed>')[0]).toMatchObject({ type: "tajweed", rule: "idgham_wo_ghunnah" });
    });

    it("drops unknown or broken markup instead of printing it", () => {
        expect(visible("بِسْمِ <b>ٱللَّهِ</b> <span class=end>١<span/>")).toBe("بِسْمِ ٱللَّهِ ١");
        expect(visible("ab<tajweed class=ghunnah>c")).toBe("abc");
    });
});
