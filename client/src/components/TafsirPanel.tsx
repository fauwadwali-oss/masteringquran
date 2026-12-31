import { ISLAMIC_DATA_BASE as DATA_BASE } from "@/lib/hadith";
import { useEffect, useState } from "react";
import { Loader2, AlertCircle } from "lucide-react";

interface TafsirPanelProps {
    surah: number;
    ayah: number;
    slug: string;
    editionName: string;
}


// Strip HTML/Markdown artifacts that occasionally appear in the source data
const cleanTafsirText = (text: string): string =>
    text
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>\s*<p>/gi, "\n\n")
        .replace(/<[^>]+>/g, "")
        .trim();

export default function TafsirPanel({ surah, ayah, slug, editionName }: TafsirPanelProps) {
    const [text, setText] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setNotFound(false);
        setFailed(false);
        setText(null);

        const url = `${DATA_BASE}/tafsir/${slug}/${surah}/${ayah}.json`;
        fetch(url)
            .then(async (r) => {
                if (!r.ok) {
                    if (cancelled) return;
                    // A server fault is not the same as a verse without commentary.
                    if (r.status >= 500) setFailed(true);
                    else setNotFound(true);
                    setLoading(false);
                    return;
                }
                const data = await r.json();
                if (cancelled) return;
                setText(cleanTafsirText(data.text || ""));
                setLoading(false);
            })
            .catch((e) => {
                if (cancelled) return;
                // Not JSON: there is no such file. Anything else: it could not be reached.
                if (e instanceof SyntaxError) setNotFound(true);
                else setFailed(true);
                setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [surah, ayah, slug, attempt]);

    return (
        <div className="mt-2 p-5 rounded-xl bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/20 dark:to-slate-900 border border-amber-200/60 dark:border-amber-900/30">
            <div className="flex items-center gap-2 mb-3">
                <div className="w-1 h-4 bg-amber-500 rounded-full"></div>
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                    Tafsir — {editionName}
                </p>
            </div>
            {loading ? (
                <div className="flex items-center gap-2 py-2 text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm">Loading tafsir…</span>
                </div>
            ) : failed ? (
                <div role="alert" className="py-2 text-sm text-slate-600 dark:text-slate-300">
                    <p>The tafsir could not be loaded. Check your internet connection.</p>
                    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-1 min-h-11 font-semibold text-amber-700 dark:text-amber-400">Try again</button>
                </div>
            ) : notFound ? (
                <div className="flex items-center gap-2 py-2 text-slate-500">
                    <AlertCircle className="h-4 w-4" />
                    <span className="text-sm">No commentary available for this verse in this edition.</span>
                </div>
            ) : (
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[15px] whitespace-pre-wrap">
                    {text}
                </p>
            )}
        </div>
    );
}
