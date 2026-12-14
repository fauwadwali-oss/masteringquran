import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Loader2, ExternalLink, BookOpen, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ISLAMIC_DATA_BASE as DATA_BASE, publishedNumber, sunnahUrl as sunnahLink, type HadithRecord as Hadith } from "@/lib/hadith";



interface CollectionData {
    metadata: {
        name: string;
        sections?: Record<string, string>;
    };
    hadiths: Hadith[];
}

type CollectionSlug = "bukhari" | "muslim" | "both";

// Module-level cache so the large JSONs are fetched at most once per session.
const COLLECTION_CACHE = new Map<string, CollectionData>();
const INFLIGHT = new Map<string, Promise<CollectionData>>();

async function loadCollection(slug: "bukhari" | "muslim"): Promise<CollectionData> {
    const cached = COLLECTION_CACHE.get(slug);
    if (cached) return cached;
    const inflight = INFLIGHT.get(slug);
    if (inflight) return inflight;
    const p = (async () => {
        const r = await fetch(`${DATA_BASE}/hadith/editions/eng-${slug}.min.json`);
        if (!r.ok) throw new Error(`Failed to load ${slug}`);
        const data: CollectionData = await r.json();
        COLLECTION_CACHE.set(slug, data);
        return data;
    })();
    INFLIGHT.set(slug, p);
    try {
        return await p;
    } finally {
        INFLIGHT.delete(slug);
    }
}

// Whole-word matching, because plain substrings attach unrelated hadiths: "Hud" is inside "Khudri" and
// "Hudaibiya", "Lut" inside "solution". Single names match case-sensitively (they are capitalised in the
// English text); phrases like "Son of Mary" ignore case. No lookbehind: older iPhones cannot parse it.
const NAME_CHAR = "A-Za-z\u00C0-\u024F";
const APOSTROPHE = "['’`ʿ]";

function termPattern(term: string): RegExp {
    const body = escapeRegExp(term).replace(/'/g, APOSTROPHE);
    return new RegExp(`(^|[^${NAME_CHAR}])(${body})(?![${NAME_CHAR}])`, term.includes(" ") ? "gi" : "g");
}

// A name used for a narrator or another person, not the prophet: "Abu Salih", "Narrated Isma`il",
// "Ayyub bin ...", "on the authority of Yunus".
const NARRATOR_BEFORE = /(?:\b(?:Abu|Abi|Umm|Ibn|bin|Narrated|narrated by|related by|reported by|transmitted by|authority of|sub[- ]?narrator)|\bb\.)\s*:?\s*$/i;
const NARRATOR_AFTER = /^[\s,(]*(?:bin\b|ibn\b|b\.|reported\b|narrated\b|(?:a|the|one of the)?\s*sub[- ]?narrators?\b|\(?one of the narrators\b)/i;

// Known false matches for one prophet. Under Jesus, "Messiah" also names the False Messiah (Ad-Dajjal).
const FALSE_MATCHES: Record<string, { before?: RegExp; after?: RegExp }[]> = {
    isa: [
        { before: /\b(?:false|imposter|impostor|lying)[\s-]*$/i },
        { after: /^[\s,(-]*(?:(?:A[dl]|the)[-\s]*)?Dajjal/i },
        { before: /\bDajjal[\s,)-]*(?:the\s*)?$/i },
    ],
};

export interface TermMatch {
    start: number;
    end: number;
}

/** Where the text really mentions the prophet, after narrator names and known false matches are left out. */
export function findTermMatches(text: string, terms: string[], prophetId = "", exclusions: string[] = []): TermMatch[] {
    if (!text || !terms.length) return [];
    // Narrator phrases such as "Abu Musa" are blanked out (same length, so positions still line up).
    let haystack = text;
    for (const ex of exclusions) if (ex) haystack = haystack.split(ex).join(" ".repeat(ex.length));
    const falseMatches = FALSE_MATCHES[prophetId] ?? [];
    const out: TermMatch[] = [];
    for (const term of terms) {
        const re = termPattern(term);
        for (let m = re.exec(haystack); m; m = re.exec(haystack)) {
            const start = m.index + m[1].length;
            const end = start + m[2].length;
            const before = haystack.slice(Math.max(0, start - 40), start);
            const after = haystack.slice(end, end + 40);
            if (NARRATOR_BEFORE.test(before) || NARRATOR_AFTER.test(after)) continue;
            if (falseMatches.some((f) => (f.before ? f.before.test(before) : true) && (f.after ? f.after.test(after) : true))) continue;
            out.push({ start, end });
        }
    }
    // Longer matches first when two terms overlap ("Son of Mary" and "Mary"), then in text order.
    out.sort((a, b) => a.start - b.start || b.end - a.end);
    return out.filter((r, i) => i === 0 || r.start >= out[i - 1].end);
}

export function mentionsProphet(text: string, terms: string[], prophetId = "", exclusions: string[] = []): boolean {
    return findTermMatches(text, terms, prophetId, exclusions).length > 0;
}

function highlightTerms(text: string, terms: string[], prophetId: string, exclusions: string[]): ReactNode {
    const hits = findTermMatches(text, terms, prophetId, exclusions);
    if (!hits.length) return text;
    const parts: ReactNode[] = [];
    let pos = 0;
    hits.forEach((h, i) => {
        if (h.start < pos) return;
        parts.push(text.slice(pos, h.start));
        parts.push(
            <mark key={i} className="bg-emerald-200/80 dark:bg-emerald-800/60 text-emerald-900 dark:text-emerald-200 rounded px-0.5">{text.slice(h.start, h.end)}</mark>,
        );
        pos = h.end;
    });
    parts.push(text.slice(pos));
    return parts;
}

function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface Props {
    prophetId: string;
    prophetName: string;
    searchTerms: string[];               // e.g. ["Abraham", "Ibrahim"]
    narratorExclusions?: string[];       // e.g. ["Abu Musa"]
}

const PAGE_SIZE = 8;

export default function ProphetHadithBrowser({
    prophetId,
    prophetName,
    searchTerms,
    narratorExclusions = [],
}: Props) {
    // Special case flag: Muhammad ﷺ appears in virtually every hadith as the narrator.
    // For him, we render a "browse all collections" card instead of filtered results.
    const isMuhammadCase = prophetId === "muhammad" || !searchTerms.length;

    const [collection, setCollection] = useState<CollectionSlug>("bukhari");
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [bukhariData, setBukhariData] = useState<CollectionData | null>(null);
    const [muslimData, setMuslimData] = useState<CollectionData | null>(null);
    const [page, setPage] = useState(1);

    // Load the selected collection(s). Skip for Muhammad case since we won't use the data.
    useEffect(() => {
        if (isMuhammadCase) return;
        let cancelled = false;
        setLoading(true);
        setErr(null);
        setPage(1);
        const needed: Array<"bukhari" | "muslim"> =
            collection === "both" ? ["bukhari", "muslim"] :
            collection === "bukhari" ? ["bukhari"] : ["muslim"];
        Promise.all(needed.map(loadCollection))
            .then((datas) => {
                if (cancelled) return;
                needed.forEach((slug, i) => {
                    if (slug === "bukhari") setBukhariData(datas[i]);
                    if (slug === "muslim") setMuslimData(datas[i]);
                });
                setLoading(false);
            })
            .catch(() => {
                if (!cancelled) {
                    setErr("Couldn't load the hadith collections. Try again later.");
                    setLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [collection, isMuhammadCase]);

    // Filter hadiths by search terms in text, excluding narrator-only matches
    const matches = useMemo(() => {
        const out: Array<{ collection: "bukhari" | "muslim"; h: Hadith }> = [];
        if (isMuhammadCase) return out;
        const push = (data: CollectionData | null, slug: "bukhari" | "muslim") => {
            if (!data) return;
            for (const h of data.hadiths) {
                if (!mentionsProphet(h.text, searchTerms, prophetId, narratorExclusions)) continue;
                out.push({ collection: slug, h });
            }
        };
        if (collection === "bukhari" || collection === "both") push(bukhariData, "bukhari");
        if (collection === "muslim" || collection === "both") push(muslimData, "muslim");
        return out;
    }, [collection, bukhariData, muslimData, searchTerms, narratorExclusions, isMuhammadCase, prophetId]);

    // After all hooks, we can early-return for the Muhammad case.
    if (isMuhammadCase) {
        return (
            <Card className="border border-indigo-200 dark:border-indigo-900/40 bg-gradient-to-br from-indigo-50/40 to-white dark:from-indigo-950/20 dark:to-slate-900">
                <CardContent className="p-5 space-y-2">
                    <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-indigo-600" />
                        <h3 className="font-semibold text-slate-900 dark:text-white">Hadiths from Prophet Muhammad ﷺ</h3>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        Browse the full collections of Sahih al-Bukhari and Sahih Muslim, over 15,000 hadiths combined, organized by book and chapter.
                    </p>
                    <div className="flex gap-2 pt-2 flex-wrap">
                        <a
                            href="/hadith"
                            className="inline-flex items-center gap-1 text-sm font-medium text-indigo-700 dark:text-indigo-400 hover:underline"
                        >
                            Open all collections <ExternalLink className="h-3 w-3" />
                        </a>
                    </div>
                </CardContent>
            </Card>
        );
    }

    const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    const pageItems = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    return (
        <Card className="border border-indigo-200 dark:border-indigo-900/40 bg-gradient-to-br from-indigo-50/40 to-white dark:from-indigo-950/20 dark:to-slate-900">
            <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-indigo-600" />
                        <h3 className="font-semibold text-slate-900 dark:text-white">
                            Hadiths mentioning {prophetName}
                        </h3>
                    </div>
                    <Select value={collection} onValueChange={(v: CollectionSlug) => setCollection(v)}>
                        <SelectTrigger className="w-[180px]">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="bukhari">Sahih al-Bukhari</SelectItem>
                            <SelectItem value="muslim">Sahih Muslim</SelectItem>
                            <SelectItem value="both">Both collections</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <p className="text-xs text-slate-500">
                    Searching: {searchTerms.join(", ")}
                </p>

                {loading && (
                    <div className="flex items-center gap-2 text-sm text-slate-500 py-6 justify-center">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading hadith collection...
                    </div>
                )}

                {err && (
                    <div className="flex items-center gap-2 text-sm text-rose-600 py-4">
                        <AlertCircle className="h-4 w-4" /> {err}
                    </div>
                )}

                {!loading && !err && matches.length === 0 && (
                    <p className="text-sm text-slate-500 py-4 text-center">
                        No hadiths found mentioning {prophetName} in this collection.
                    </p>
                )}

                {!loading && !err && matches.length > 0 && (
                    <>
                        <p className="text-xs text-slate-500">
                            Found <strong>{matches.length}</strong> hadith{matches.length === 1 ? "" : "s"}.
                            Showing {(page - 1) * PAGE_SIZE + 1},{Math.min(page * PAGE_SIZE, matches.length)}.
                        </p>
                        <div className="space-y-3">
                            {pageItems.map(({ collection: c, h }) => (
                                <HadithCard
                                    key={`${c}-${h.hadithnumber}`}
                                    collection={c}
                                    hadith={h}
                                    searchTerms={searchTerms}
                                    prophetId={prophetId}
                                    exclusions={narratorExclusions}
                                />
                            ))}
                        </div>
                        {totalPages > 1 && (
                            <div className="flex items-center justify-between pt-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={page === 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" /> Previous
                                </Button>
                                <span className="text-xs text-slate-500">
                                    Page {page} of {totalPages}
                                </span>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={page === totalPages}
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                >
                                    Next <ChevronRight className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}

function HadithCard({
    collection,
    hadith,
    searchTerms,
    prophetId,
    exclusions,
}: {
    collection: "bukhari" | "muslim";
    hadith: Hadith;
    searchTerms: string[];
    prophetId: string;
    exclusions: string[];
}) {
    const collectionName = collection === "bukhari" ? "Sahih al-Bukhari" : "Sahih Muslim";
    const sunnahUrl = sunnahLink(hadith, collection);
    const number = publishedNumber(hadith, collection);

    return (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">{collectionName}</span>
                    <span className="text-slate-400">{number ? `#${number}` : "Unnumbered"}</span>
                    {hadith.reference && (
                        <span className="text-slate-400">
                            (Book {hadith.reference.book}, Hadith {hadith.reference.hadith})
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {sunnahUrl && <a
                        href={sunnahUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-slate-500 hover:text-indigo-600 inline-flex items-center gap-0.5"
                        title="View on sunnah.com"
                    >
                        sunnah.com <ExternalLink className="h-2.5 w-2.5" />
                    </a>}
                </div>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{highlightTerms(hadith.text, searchTerms, prophetId, exclusions)}</p>
        </div>
    );
}
