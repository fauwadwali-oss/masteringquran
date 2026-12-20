import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { App as CapacitorApp } from "@capacitor/app";
import { Award, Bookmark, ChevronRight, Gauge, Headphones, Info, LifeBuoy, Lock, LogOut, MapPin, Mic, NotebookPen, Scale, Trash2, User, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import AppSheet from "@/app/AppSheet";
import { primaryButton } from "@/app/parts";
import { useSittings } from "@/app/useSittings";
import LocationPicker from "@/components/LocationPicker";
import LoginModal from "@/components/LoginModal";
import { ReciterPicker } from "@/components/ReciterPicker";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { isNativePlatform } from "@/lib/api";
import { paceSummary } from "@/lib/sittings";
import { cn } from "@/lib/utils";

const PROVIDERS: Record<string, string> = { apple: "Apple", google: "Google", email: "email" };
const row = "flex min-h-[3.25rem] w-full items-center gap-3.5 border-b border-[var(--app-line)] py-2 text-left last:border-0";

function RowBody({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value?: string }) {
    return (
        <>
            <Icon className="h-5 w-5 shrink-0 text-[var(--app-accent)]" strokeWidth={1.8} />
            <span className="min-w-0 flex-1">
                <span className="block">{label}</span>
                {value && <span className="block text-[0.88rem] leading-snug text-[var(--app-muted)]">{value}</span>}
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--app-muted)]" />
        </>
    );
}
const RowLink = ({ to, ...body }: { to: string; icon: LucideIcon; label: string; value?: string }) => <Link to={to} className={row}><RowBody {...body} /></Link>;

function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="mt-7">
            <h2 className="app-ui text-base font-semibold">{title}</h2>
            {children}
        </section>
    );
}

/** The person, their choices, and everything about the app. Works with or without an account. */
export default function AppAccount() {
    const { user, loading, signOut } = useAuth();
    const { plan, place, setPlace } = useSittings();
    const { reciter, setReciter } = usePlayer();
    const [loginOpen, setLoginOpen] = useState(false);
    const [cityOpen, setCityOpen] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const [version, setVersion] = useState("");

    useEffect(() => {
        if (!isNativePlatform()) return;
        let here = true;
        CapacitorApp.getInfo().then((i) => here && setVersion(`${i.version} (${i.build})`), () => undefined);
        return () => {
            here = false;
        };
    }, []);

    const name = typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
    const ways = (user?.identities ?? []).map((i) => PROVIDERS[i.provider]).filter((w, i, all) => w && all.indexOf(w) === i);

    const leave = async () => {
        setLeaving(true);
        const out = await signOut().catch(() => false);
        setLeaving(false);
        if (out) toast.success("Signed out");
        else toast.error("Could not sign out. Please try again.");
    };

    return (
        <div className="mx-auto max-w-xl px-5 pb-8 pt-2">
            <section aria-label="Profile" aria-busy={loading} className="min-h-[7rem] rounded-[1.4rem] border border-[var(--app-line)] bg-[var(--app-card)] px-5 py-[1.1rem]">
                {loading ? (
                    <p className="text-[var(--app-muted)]">Loading your account</p>
                ) : user ? (
                    <div className="flex items-center gap-4">
                        <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--app-mark)] text-[1.4rem] font-semibold text-[var(--app-deep)]">
                            {(name || user.email || "").charAt(0).toUpperCase() || <User className="h-6 w-6" />}
                        </span>
                        <div className="min-w-0">
                            {name && <p className="app-serif text-[1.35rem] font-medium leading-tight">{name}</p>}
                            <p className={cn("break-words", name && "text-[0.95rem] text-[var(--app-muted)]")}>{user.email}</p>
                            {ways.length > 0 && <p className="text-[0.88rem] text-[var(--app-muted)]">Signs in with {ways.join(" and ")}</p>}
                        </div>
                    </div>
                ) : (
                    <>
                        <p className="app-serif text-[1.35rem] font-medium leading-tight">You do not need an account to read</p>
                        <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">Sign in to keep bookmarks, notes and playlists on all your devices.</p>
                        <button type="button" onClick={() => setLoginOpen(true)} className={cn(primaryButton, "mt-4 w-full")}>Sign in or create an account</button>
                    </>
                )}
            </section>

            <Group title="Your reading">
                <RowLink to="/pace" icon={Gauge} label="Reading pace" value={plan ? paceSummary(plan) : "Not chosen yet"} />
                <button type="button" onClick={() => setCityOpen(true)} className={row}>
                    <RowBody icon={MapPin} label="City for prayer times" value={place?.name ?? "Not chosen yet"} />
                </button>
                <div className={row}>
                    <Mic className="h-5 w-5 shrink-0 text-[var(--app-accent)]" strokeWidth={1.8} />
                    <div className="min-w-0 flex-1">
                        <p className="mb-1">Reciter</p>
                        <ReciterPicker value={reciter} onChange={setReciter} />
                    </div>
                </div>
            </Group>

            <Group title="Saved">
                <RowLink to="/bookmarks" icon={Bookmark} label="Bookmarks" />
                <RowLink to="/notes" icon={NotebookPen} label="Notes" />
                <RowLink to="/playlists" icon={Headphones} label="Playlists" />
            </Group>

            <Group title="About the app">
                <RowLink to="/credits" icon={Award} label="Credits" value="The people and projects behind the app" />
                <RowLink to="/privacy" icon={Lock} label="Privacy" />
                <RowLink to="/terms" icon={Scale} label="Terms" />
                <RowLink to="/support" icon={LifeBuoy} label="Help and contact" />
                <RowLink to="/about" icon={Info} label="About Mastering Quran" />
            </Group>

            {user && (
                <Group title="Account">
                    <button type="button" disabled={leaving} onClick={leave} className={cn(row, "disabled:opacity-50")}>
                        <LogOut className="h-5 w-5 shrink-0 text-[var(--app-accent)]" strokeWidth={1.8} />
                        <span className="flex-1">Sign out</span>
                    </button>
                    <Link to="/account/delete" className={cn(row, "text-[var(--app-muted)]")}>
                        <Trash2 className="h-5 w-5 shrink-0" strokeWidth={1.8} />
                        <span className="flex-1">Delete account</span>
                        <ChevronRight className="h-5 w-5 shrink-0" />
                    </Link>
                </Group>
            )}

            {version && <p className="mt-8 text-center text-[0.88rem] text-[var(--app-muted)]">Mastering Quran {version}</p>}

            <AppSheet open={cityOpen} onClose={() => setCityOpen(false)} title="Your city" tall>
                <LocationPicker
                    onSelect={(p) => {
                        setPlace(p);
                        setCityOpen(false);
                    }}
                />
            </AppSheet>
            <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
        </div>
    );
}
