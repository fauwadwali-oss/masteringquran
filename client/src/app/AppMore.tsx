import { useState } from "react";
import { Link } from "react-router-dom";
import {
    BookOpenText, Bookmark, Calculator, CalendarDays, ChevronRight, CircleHelp, Compass, Gauge, HandHeart, Heart, Info, Landmark, Layers,
    Library, LifeBuoy, ListChecks, Lock, MapPinned, MessageCircle, Moon, NotebookPen, Quote, Scale, ScrollText, Search, Share2, Sparkles,
    SunMedium, Target, User, Users, Clock, type LucideIcon,
} from "lucide-react";
import LoginModal from "@/components/LoginModal";
import { TabTitle } from "@/app/parts";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useUserPreferences, type FontSize } from "@/components/UserPreferences";
import { cn } from "@/lib/utils";

type Item = [LucideIcon, string, string];
export const MORE_GROUPS: [string, Item[]][] = [
    ["Daily", [[Clock, "Prayer times", "/prayer-times"], [Compass, "Qibla", "/qibla"], [SunMedium, "Adhkar", "/adhkar"], [HandHeart, "Duas", "/duas"], [Moon, "Ramadan", "/ramadan"], [CalendarDays, "Calendar", "/calendar"], [Quote, "Daily verse", "/daily"]]],
    ["Study", [[Library, "Hadith", "/hadith"], [MessageCircle, "Ask Wali", "/ask"], [Sparkles, "99 Names", "/names"], [Layers, "Topics", "/topics"], [Users, "Prophets", "/prophets"], [Landmark, "Seerah", "/seerah"], [BookOpenText, "Glossary", "/glossary"]]],
    ["My practice", [[Gauge, "Reading pace", "/pace"], [Target, "Memorize", "/memorize"], [ListChecks, "Plans", "/plans"], [Bookmark, "Bookmarks", "/bookmarks"], [NotebookPen, "Notes", "/notes"], [CircleHelp, "Quiz", "/quiz"], [Layers, "Flashcards", "/flashcards"]]],
    ["Tools", [[Calculator, "Zakat", "/zakat"], [MapPinned, "Hajj guide", "/hajj"], [Share2, "Share a verse", "/share"]]],
];
export const MORE_ROWS: Item[] = [
    [Info, "About", "/about"], [CircleHelp, "Questions", "/faq"], [LifeBuoy, "Support", "/support"], [ScrollText, "Sources", "/sources"],
    [Lock, "Privacy", "/privacy"], [Scale, "Terms", "/terms"], [Heart, "In loving memory", "/in-loving-memory"],
];
const SIZES: [FontSize, string][] = [["sm", "Small"], ["md", "Normal"], ["lg", "Large"], ["xl", "Largest"]];

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
    return (
        <div className="py-3">
            <p className="mb-1.5">{label}</p>
            <div role="group" aria-label={label} className="flex flex-wrap rounded-2xl bg-[var(--app-soft)] p-1">
                {options.map(([id, text]) => (
                    <button key={id} type="button" aria-pressed={value === id} onClick={() => value !== id && onChange(id)} className={cn("min-h-11 flex-1 rounded-xl px-2 text-[0.9rem] font-semibold", value === id ? "bg-[var(--app-card)] text-[var(--app-ink)] shadow-sm" : "text-[var(--app-muted)]")}>
                        {text}
                    </button>
                ))}
            </div>
        </div>
    );
}

const row = "flex min-h-[3.25rem] w-full items-center gap-3.5 border-b border-[var(--app-line)] text-left last:border-0";

export default function AppMore() {
    const { user } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const { fontSize, setFontSize } = useUserPreferences();
    const [loginOpen, setLoginOpen] = useState(false);
    const account = (
        <>
            <User className="h-5 w-5 text-[var(--app-accent)]" strokeWidth={1.8} />
            <span className="min-w-0 flex-1">{user ? "Account" : "Sign in"}</span>
            <ChevronRight className="h-5 w-5 text-[var(--app-muted)]" />
        </>
    );

    return (
        <div className="mx-auto max-w-xl px-5 pb-8">
            <TabTitle title="More" detail="Everything else, one tap away" />
            <Link to="/search" className="flex min-h-[3.1rem] items-center gap-3 rounded-full bg-[var(--app-soft)] px-5 text-[var(--app-deep)]">
                <Search className="h-5 w-5" strokeWidth={1.8} /> Search the Quran
            </Link>

            {MORE_GROUPS.map(([title, items]) => (
                <section key={title} className="mt-6">
                    <h2 className="app-ui mb-2 text-base font-semibold">{title}</h2>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.4rem),1fr))] gap-2">
                        {items.map(([Icon, label, to]) => (
                            <Link key={to} to={to} className="flex min-h-[4.9rem] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--app-line)] bg-[var(--app-card)] px-1.5 py-2.5 text-center text-[0.88rem] font-medium leading-tight">
                                <Icon className="h-[1.4rem] w-[1.4rem] text-[var(--app-accent)]" strokeWidth={1.7} />
                                {label}
                            </Link>
                        ))}
                    </div>
                </section>
            ))}

            <section className="mt-7">
                <h2 className="app-ui text-base font-semibold">Settings</h2>
                {toggleTheme && <Choice label="Appearance" value={theme} options={[["light", "Light"], ["dark", "Dark"]]} onChange={() => toggleTheme()} />}
                <Choice label="Text size" value={fontSize} options={SIZES} onChange={setFontSize} />
            </section>

            <section className="mt-3">
                {user ? <Link to="/account" className={row}>{account}</Link> : <button type="button" onClick={() => setLoginOpen(true)} className={row}>{account}</button>}
                {MORE_ROWS.map(([Icon, label, to]) => (
                    <Link key={to} to={to} className={row}>
                        <Icon className="h-5 w-5 text-[var(--app-accent)]" strokeWidth={1.8} />
                        <span className="min-w-0 flex-1">{label}</span>
                        <ChevronRight className="h-5 w-5 text-[var(--app-muted)]" />
                    </Link>
                ))}
            </section>
            <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
        </div>
    );
}
