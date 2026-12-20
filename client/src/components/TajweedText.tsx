// Quran.com returns tajweed-colored text as HTML with <tajweed class="rule_name">...</tajweed> tags.
// This component parses those and renders them with a color legend.
// Rule color reference from the tajweed colour standard used by most mushafs.

const TAJWEED_COLORS: Record<string, string> = {
    // Obligatory / permissible prolongations
    madda_obligatory: "text-red-600 dark:text-red-400",
    madda_permissible: "text-amber-600 dark:text-amber-400",
    madda_necessary: "text-fuchsia-700 dark:text-fuchsia-400",
    madda_normal: "text-emerald-600 dark:text-emerald-400",

    // Ghunnah + idgham
    ghunnah: "text-cyan-600 dark:text-cyan-400",
    idgham_ghunnah: "text-cyan-700 dark:text-cyan-300",
    idgham_wo_ghunnah: "text-blue-600 dark:text-blue-400",
    idgham_shafawi: "text-blue-700 dark:text-blue-300",
    idgham_mutajanisayn: "text-indigo-700 dark:text-indigo-400",
    idgham_mutaqaribayn: "text-indigo-700 dark:text-indigo-400",

    // Iqlab
    iqlab: "text-orange-600 dark:text-orange-400",

    // Ikhfa
    ikhafa: "text-teal-600 dark:text-teal-400",
    ikhafa_shafawi: "text-teal-700 dark:text-teal-300",

    // Qalqalah
    qalaqah: "text-rose-700 dark:text-rose-400",

    // Hamza
    ham_wasl: "text-slate-400 dark:text-slate-500",
    slnt: "text-slate-400 dark:text-slate-500",
    laam_shamsiyah: "text-slate-400 dark:text-slate-500",
};

const RULE_LABELS: Record<string, string> = {
    madda_obligatory: "Madd Wajib",
    madda_permissible: "Madd Jaʾiz",
    madda_necessary: "Madd Lazim",
    madda_normal: "Madd Tabīʿi",
    ghunnah: "Ghunnah",
    idgham_ghunnah: "Idgham w/ Ghunnah",
    idgham_wo_ghunnah: "Idgham w/o Ghunnah",
    idgham_shafawi: "Idgham Shafawi",
    idgham_mutajanisayn: "Idgham Mutajanisayn",
    idgham_mutaqaribayn: "Idgham Mutaqaribayn",
    iqlab: "Iqlab",
    ikhafa: "Ikhfa",
    ikhafa_shafawi: "Ikhfa Shafawi",
    qalaqah: "Qalqalah",
    ham_wasl: "Hamzat al-Wasl",
    slnt: "Silent",
    laam_shamsiyah: "Lām Shamsiyyah",
};

// Quran.com spells this rule idgham_wo_ghunnah; older code and data used idgham_no_ghunnah.
const RULE_ALIASES: Record<string, string> = { idgham_no_ghunnah: "idgham_wo_ghunnah" };

export function ruleKey(raw: string): string {
    const k = raw.replace(/["']/g, "").trim().split(/\s+/)[0] ?? "";
    return RULE_ALIASES[k] ?? k;
}

export interface Token {
    type: "plain" | "tajweed" | "end";
    text: string;
    rule?: string;
}

const TAG = /<\s*(\/?)\s*([a-zA-Z]+)([^>]*)>/g;

/**
 * Walks the markup with a stack, because Quran.com nests rules (2:190 has a silent alif inside a
 * madd: <tajweed class=madda_obligatory>ُوٓ<tajweed class=slnt>اْ</tajweed>‌ۚ</tajweed>). Text takes the
 * innermost rule. Tags are never emitted as text; unknown tags are dropped and a stray "<" or ">" too.
 */
export function tokenize(input: string): Token[] {
    if (!input) return [];
    const tokens: Token[] = [];
    const rules: string[] = [];
    let endDepth = 0; // inside <span class=end>
    const spans: ("end" | "other")[] = [];
    const push = (raw: string) => {
        const text = raw.replace(/[<>]/g, "");
        if (!text) return;
        const type: Token["type"] = endDepth > 0 ? "end" : rules.length ? "tajweed" : "plain";
        const rule = type === "tajweed" ? rules[rules.length - 1] : undefined;
        const last = tokens[tokens.length - 1];
        if (last && last.type === type && last.rule === rule) last.text += text;
        else tokens.push(rule ? { type, text, rule } : { type, text });
    };
    let pos = 0;
    TAG.lastIndex = 0;
    for (let m = TAG.exec(input); m; m = TAG.exec(input)) {
        push(input.slice(pos, m.index));
        pos = m.index + m[0].length;
        const closing = m[1] === "/";
        const name = m[2].toLowerCase();
        const selfClosing = /\/\s*$/.test(m[3]);
        const cls = /class\s*=\s*["']?([^"'\s>/]+)/.exec(m[3])?.[1] ?? "";
        if (name === "tajweed") {
            if (closing) rules.pop();
            else if (!selfClosing) rules.push(ruleKey(cls));
        } else if (name === "span") {
            // Quran.com has also sent the verse-end span closed as "<span/>".
            if (closing || selfClosing) {
                if (spans.pop() === "end") endDepth--;
            } else {
                const isEnd = cls === "end";
                spans.push(isEnd ? "end" : "other");
                if (isEnd) endDepth++;
            }
        }
    }
    push(input.slice(pos));
    return tokens;
}

export default function TajweedText({ html, className = "" }: { html: string; className?: string }) {
    const tokens = tokenize(html);
    return (
        <p className={className} dir="rtl">
            {tokens.map((t, i) => {
                if (t.type === "tajweed" && t.rule) {
                    return (
                        <span
                            key={i}
                            className={TAJWEED_COLORS[t.rule] || "text-slate-900 dark:text-slate-100"}
                            title={RULE_LABELS[t.rule] || t.rule}
                        >
                            {t.text}
                        </span>
                    );
                }
                if (t.type === "end") {
                    // Verse-end ornament — subtle gold glyph, smaller than main text
                    return (
                        <span key={i} className="inline-block mx-1 text-amber-600 dark:text-amber-400 opacity-70 text-[0.7em] font-amiri align-middle">
                            {/* One string, so Amiri can draw the number inside the ornament */}
                            {`۝${t.text.trim()}`}
                        </span>
                    );
                }
                return <span key={i}>{t.text}</span>;
            })}
        </p>
    );
}

export function TajweedLegend() {
    const rules = [
        "madda_obligatory",
        "madda_permissible",
        "madda_normal",
        "ghunnah",
        "idgham_ghunnah",
        "idgham_wo_ghunnah",
        "iqlab",
        "ikhafa",
        "qalaqah",
        "ham_wasl",
    ];
    return (
        <div className="flex flex-wrap gap-2 text-[11px]">
            {rules.map((r) => (
                <span key={r} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800">
                    <span className={`font-amiri text-base ${TAJWEED_COLORS[r] || ""}`}>ﻢ</span>
                    <span className="text-slate-600 dark:text-slate-400">{RULE_LABELS[r]}</span>
                </span>
            ))}
        </div>
    );
}
