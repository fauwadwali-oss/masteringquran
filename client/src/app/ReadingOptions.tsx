import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import AppSheet from "@/app/AppSheet";
import { ARABIC_SIZES, type ReadingChoices } from "@/app/useReadingChoices";
import { ReciterPicker } from "@/components/ReciterPicker";
import { usePlayer } from "@/contexts/PlayerContext";
import { useTheme } from "@/contexts/ThemeContext";
import { TRANSLATIONS } from "@/lib/study-editions";
import { cn } from "@/lib/utils";

interface ReadingOptionsProps {
    open: boolean;
    onClose: () => void;
    choices: ReadingChoices;
}

const BISMILLAH = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";

function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
    const id = useId();
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-labelledby={id}
            onClick={() => onChange(!checked)}
            className="flex min-h-11 w-full items-center gap-3 py-2 text-left"
        >
            <span className="min-w-0 flex-1">
                <span id={id} className="block text-[1.05rem] text-[var(--app-ink)]">{label}</span>
                {hint ? <span className="block text-[0.85rem] text-[var(--app-muted)]">{hint}</span> : null}
            </span>
            <span
                className={cn(
                    "relative h-7 w-12 flex-none rounded-full border",
                    checked ? "border-[var(--app-accent)] bg-[var(--app-accent)]" : "border-[var(--app-line)] bg-[var(--app-soft)]",
                )}
            >
                <span
                    className={cn(
                        "absolute top-[0.2rem] h-5 w-5 rounded-full",
                        checked ? "left-[1.55rem] bg-[var(--app-on-accent)]" : "left-[0.2rem] bg-[var(--app-muted)]",
                    )}
                />
            </span>
        </button>
    );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
    return (
        <div>
            <label htmlFor={id} className="block text-[0.9rem] text-[var(--app-muted)]">{label}</label>
            {children}
        </div>
    );
}

const selectClass = "mt-1 h-11 w-full rounded-xl border border-[var(--app-line)] bg-[var(--app-card)] px-3 text-[1rem] text-[var(--app-ink)]";

export default function ReadingOptions({ open, onClose, choices }: ReadingOptionsProps) {
    const { reciter, setReciter } = usePlayer();
    const { theme, toggleTheme } = useTheme();
    const size = ARABIC_SIZES[choices.size] ?? 2.1;
    const stepId = useId();

    return (
        <AppSheet open={open} onClose={onClose} title="Text and recitation" tall>
            <div className="flex flex-col gap-5 pb-2">
                <div>
                    <div className="flex items-center gap-3">
                        <span id={stepId} className="min-w-0 flex-1 text-[1.05rem] text-[var(--app-ink)]">Arabic size</span>
                        <button
                            type="button"
                            aria-label="Smaller Arabic text"
                            disabled={choices.size <= 0}
                            onClick={() => choices.setSize(Math.max(0, choices.size - 1))}
                            className="grid h-11 w-11 flex-none place-items-center rounded-full border border-[var(--app-line)] text-[var(--app-deep)] disabled:opacity-40"
                        >
                            <Minus className="h-5 w-5" />
                        </button>
                        <button
                            type="button"
                            aria-label="Larger Arabic text"
                            disabled={choices.size >= ARABIC_SIZES.length - 1}
                            onClick={() => choices.setSize(Math.min(ARABIC_SIZES.length - 1, choices.size + 1))}
                            className="grid h-11 w-11 flex-none place-items-center rounded-full border border-[var(--app-line)] text-[var(--app-deep)] disabled:opacity-40"
                        >
                            <Plus className="h-5 w-5" />
                        </button>
                    </div>
                    <p aria-live="polite" className="mt-1 text-[0.85rem] text-[var(--app-muted)]">
                        Size {choices.size + 1} of {ARABIC_SIZES.length}
                    </p>
                    <p
                        dir="rtl"
                        lang="ar"
                        aria-labelledby={stepId}
                        className="font-amiri mt-2 break-words rounded-2xl bg-[var(--app-soft)] px-4 py-3 leading-[2.45] text-[var(--app-ink)]"
                        style={{ fontSize: `${size}rem` }}
                    >
                        {BISMILLAH}
                    </p>
                </div>

                <Field id="app-translation" label="Translation">
                    <select
                        id="app-translation"
                        value={choices.translation}
                        onChange={(e) => choices.setTranslation(e.target.value)}
                        className={selectClass}
                    >
                        {TRANSLATIONS.map((t) => (
                            <option key={t.id} value={t.id}>{t.name} · {t.language}</option>
                        ))}
                    </select>
                </Field>

                <Field id="app-second-translation" label="Second translation">
                    <select
                        id="app-second-translation"
                        value={choices.second}
                        onChange={(e) => choices.setSecond(e.target.value)}
                        className={selectClass}
                    >
                        <option value="">None</option>
                        {TRANSLATIONS.map((t) => (
                            <option key={t.id} value={t.id}>{t.name} · {t.language}</option>
                        ))}
                    </select>
                </Field>

                <div className="divide-y divide-[var(--app-line)]">
                    <Switch
                        label="Tajweed colours"
                        hint="Colour the Arabic by the rules of recitation"
                        checked={choices.tajweed}
                        onChange={choices.setTajweed}
                    />
                    {toggleTheme ? (
                        <Switch label="Dark mode" checked={theme === "dark"} onChange={() => toggleTheme()} />
                    ) : null}
                </div>

                <label className="block">
                    <span className="block text-[0.9rem] text-[var(--app-muted)]">Reciter</span>
                    <ReciterPicker value={reciter} onChange={setReciter} className="mt-1 w-full" />
                </label>
            </div>
        </AppSheet>
    );
}
