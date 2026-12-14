// Checks the hadith citations in an Ask Wali answer against what the tools looked up for it.
// Nothing is downloaded here: a citation is compared with the citations the tools returned in this
// request and, for a collection a tool already loaded, with that collection's numbering.

import { HADITH_COLLECTION_NAMES, matchesPublishedNumber, type HadithRecord } from "../../client/src/lib/hadith";

export interface HadithCheck {
    kind: "hadith";
    status: "verified" | "unverified";
    /** The citation as written in the answer. */
    text: string;
    /** Normalised "Collection name number", e.g. "Sahih Muslim 1907a". */
    reference: string;
    note: string;
}

export interface HadithCitation {
    start: number;
    end: number;
    text: string;
    collection: string;
    number: string;
}

// Other common spellings of the collection names. A bare "Muslim" is left out: too common in prose.
const ALIASES: Record<string, string[]> = {
    bukhari: ["Sahih Bukhari", "al-Bukhari", "Bukhari"],
    abudawud: ["Sunan Abu Dawud", "Abu Dawud", "Abi Dawud", "Abu Dawood"],
    tirmidhi: ["Jami at-Tirmidhi", "Sunan at-Tirmidhi", "at-Tirmidhi", "Tirmidhi"],
    nasai: ["an-Nasa'i", "Nasa'i", "Nasai"],
    ibnmajah: ["Ibn Majah"],
    malik: ["Muwatta"],
};

const plain = (s: string) =>
    s
        .toLowerCase()
        .replace(/[`'’‘ʿʾ]/g, "")
        .replace(/[\s-]+/g, " ")
        .trim();

const SLUG_BY_NAME = new Map<string, string>();
for (const [slug, name] of Object.entries(HADITH_COLLECTION_NAMES)) SLUG_BY_NAME.set(plain(name), slug);
for (const [slug, names] of Object.entries(ALIASES)) for (const n of names) SLUG_BY_NAME.set(plain(n), slug);

const NAMES = [...Object.values(HADITH_COLLECTION_NAMES), ...Object.values(ALIASES).flat()]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/'/g, "[`'’‘ʿʾ]?").replace(/[\s-]+/g, "[\\s-]+"))
    .join("|");
const HADITH_RE = new RegExp(`\\b(${NAMES}),?\\s+(?:(?:no\\.|number|hadith)\\s*)?#?(\\d{1,5}[a-z]?)\\b`, "gi");

export function findHadithCitations(text: string): HadithCitation[] {
    const out: HadithCitation[] = [];
    HADITH_RE.lastIndex = 0;
    for (let m = HADITH_RE.exec(text); m; m = HADITH_RE.exec(text)) {
        const collection = SLUG_BY_NAME.get(plain(m[1]));
        if (collection) out.push({ start: m.index, end: m.index + m[0].length, text: m[0], collection, number: m[2].toLowerCase() });
    }
    return out;
}

const label = (c: { collection: string; number: string }) => `${HADITH_COLLECTION_NAMES[c.collection]} ${c.number}`;

/**
 * @param toolCitations "citation" strings the hadith tools returned while writing this answer.
 * @param loaded Collections the tools already downloaded for this answer.
 */
export function checkHadithCitations(text: string, toolCitations: string[], loaded: ReadonlyMap<string, HadithRecord[] | null> = new Map()): HadithCheck[] {
    const looked = findHadithCitations(toolCitations.join("\n"));
    const seen = new Set<string>();
    const out: HadithCheck[] = [];
    for (const c of findHadithCitations(text)) {
        const key = `${c.collection}:${c.number}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const ref = label(c);
        // "1907" in the answer covers "1907a" looked up by a tool, as the hadith page does.
        const hit = looked.find((l) => l.collection === c.collection && (l.number === c.number || (/^\d+$/.test(c.number) && l.number.replace(/[a-z]$/, "") === c.number)));
        if (hit) {
            out.push({ kind: "hadith", status: "verified", text: c.text, reference: ref, note: "Looked up for this answer." });
            continue;
        }
        const list = loaded.get(c.collection);
        if (list && !list.some((h) => matchesPublishedNumber(h, c.collection, c.number))) {
            out.push({ kind: "hadith", status: "unverified", text: c.text, reference: ref, note: `Could not verify: ${HADITH_COLLECTION_NAMES[c.collection]} has no hadith numbered ${c.number} in this edition.` });
            continue;
        }
        out.push({
            kind: "hadith",
            status: "unverified",
            text: c.text,
            reference: ref,
            note: "Not checked: this hadith was not looked up for this answer, so its number, wording and grading were not compared. Open it before relying on it.",
        });
    }
    return out;
}
