import { SECTION_LIMIT, type Section, type SectionKind } from "@/lib/app-verses";

/** The part of the Quran asked for by /quran?juz=3 and similar, or null. */
export function sectionFrom(params: URLSearchParams): Section | null {
    for (const kind of Object.keys(SECTION_LIMIT) as SectionKind[]) {
        const n = Number(params.get(kind));
        if (Number.isInteger(n) && n >= 1 && n <= SECTION_LIMIT[kind]) return { kind, number: n };
    }
    return null;
}
