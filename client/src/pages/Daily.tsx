import LoginModal from "@/components/LoginModal";
import { isNativePlatform } from "@/lib/api";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Mail, Bell, BellOff, Loader2, Check, AlertCircle, Clock, Trash2, BookOpen, Heart, Quote, GraduationCap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { trackDailyEmailSubscription } from "@/lib/conversion";
import SEO from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { isSupabaseConfigured } from "@/lib/supabase-config";
import {
    getEmailSubscription,
    upsertEmailSubscription,
    deleteEmailSubscription,
    type EmailSubscription,
} from "@/lib/queries/email-subscription";
import {
    listPushSubscriptions,
    addPushSubscription,
    removePushSubscription,
    type PushSubscriptionRow,
} from "@/lib/queries/push-subscription";

// VAPID public key, baked in via env at build time. Used only for client subscription.
// If not set, the push card becomes read-only with a helpful message.
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

const HOURS = Array.from({ length: 24 }, (_, i) => i);

const DAILY_VERSES = [
    { key: "1:5", arabic: "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", text: "You alone we worship and You alone we ask for help." },
    { key: "13:28", arabic: "أَلَا بِذِكْرِ ٱللَّهِ تَطْمَئِنُّ ٱلْقُلُوبُ", text: "Surely in the remembrance of Allah do hearts find comfort." },
    { key: "20:114", arabic: "رَّبِّ زِدْنِي عِلْمًا", text: "My Lord, increase me in knowledge." },
    { key: "94:5", arabic: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا", text: "So, surely with hardship comes ease." },
];

const DAILY_DUAS = [
    { title: "Increase in knowledge", arabic: "رَّبِّ زِدْنِي عِلْمًا", text: "My Lord, increase me in knowledge." },
    { title: "Steadfast heart", arabic: "رَبَّنَا لَا تُزِغْ قُلُوبَنَا", text: "Our Lord, do not let our hearts deviate after You have guided us." },
    { title: "Good in both worlds", arabic: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً", text: "Our Lord, grant us good in this world and good in the Hereafter." },
];

// Short excerpts of the English editions in our hadith dataset, with their published numbers.
const DAILY_HADITHS = [
    { source: "Sahih al-Bukhari 1", text: "The reward of deeds depends upon the intentions and every person will get the reward according to what he has intended.", to: "/hadith?collection=bukhari&hadith=1" },
    { source: "Sahih al-Bukhari 5027", text: "The best among you (Muslims) are those who learn the Qur'an and teach it.", to: "/hadith?collection=bukhari&hadith=5027" },
    { source: "Sahih Muslim 223", text: "Cleanliness is half of faith.", to: "/hadith?collection=muslim&hadith=223" },
];

function dailyIndex(length: number, offset = 0): number {
    const start = new Date(new Date().getFullYear(), 0, 0);
    const day = Math.floor((Date.now() - start.getTime()) / 86400000);
    return (day + offset) % length;
}

function localTz(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
        return "UTC";
    }
}

function isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isValidTimezone(value: string): boolean {
    try {
        new Intl.DateTimeFormat("en", { timeZone: value }).format();
        return true;
    } catch {
        return false;
    }
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
    const padding = "=".repeat((4 - (base64.length % 4)) % 4);
    const clean = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(clean);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
    return out;
}

function ab2b64url(buf: ArrayBuffer | null): string {
    if (!buf) return "";
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export default function Daily() {
    const { user, loading: authLoading } = useAuth();
    const [showLogin, setShowLogin] = useState(false);
    const push = !!VAPID_PUBLIC_KEY && !isNativePlatform();

    return (
        <div className="min-h-screen bg-gradient-to-b from-emerald-50/40 to-white dark:from-slate-950 dark:to-slate-900 py-10 px-4">
            <SEO
                title="Daily Reminders, Mastering Quran"
                description="Get a verse of the Quran a day by email. Pick your timezone and delivery time."
            />
            <div className="max-w-3xl mx-auto space-y-6">
                <div className="text-center space-y-2">
                    <div className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                        <Clock className="h-4 w-4" />
                        <span className="text-xs uppercase tracking-wider font-semibold">Daily Reminders</span>
                    </div>
                    <h1 className="text-3xl md:text-4xl font-bold text-slate-900 dark:text-white">A verse a day</h1>
                    <p className="text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">
                        One Quran verse delivered every day at the time you choose, {push ? "by email, push notification, or both." : "by email."}
                    </p>
                </div>

                <TodayHabitDashboard />

                {!isSupabaseConfigured() && (
                    <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20">
                        <CardContent className="p-4 flex items-start gap-2 text-sm text-amber-800 dark:text-amber-200">
                            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                            <span>Supabase isn't configured on this build, so reminders can't be saved yet.</span>
                        </CardContent>
                    </Card>
                )}

                {!authLoading && !user && (
                    <Card>
                        <CardContent className="p-6 text-center space-y-3">
                            <p className="text-slate-700 dark:text-slate-300">
                                Sign in to subscribe to daily verses.
                            </p>
                            <Button className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setShowLogin(true)}>Sign in</Button>
                        </CardContent>
                    </Card>
                )}

                {user && (
                    <>
                        <EmailSubscriptionCard userId={user.id} defaultEmail={user.email ?? ""} />
                        {push && <PushSubscriptionCard userId={user.id} />}
                    </>
                )}

                <Card className="border-slate-100 dark:border-slate-800">
                    <CardContent className="p-4 text-xs text-slate-500 space-y-1">
                        <p>
                            <strong>Privacy:</strong> Your email, timezone, and delivery time are stored in our Supabase project with row-level security, only you can read or change them. We never share your contact info.
                        </p>
                        <p>
                            <strong>How it works:</strong> A scheduled job runs every hour and sends one verse a day, at your chosen hour in your timezone. If a send fails, it tries again later the same day. You can unsubscribe anytime.
                        </p>
                    </CardContent>
                </Card>
            </div>
            <LoginModal open={showLogin} onClose={() => setShowLogin(false)} reason="Sign in to get a verse a day." />
        </div>
    );
}

function TodayHabitDashboard() {
    const verse = DAILY_VERSES[dailyIndex(DAILY_VERSES.length)];
    const dua = DAILY_DUAS[dailyIndex(DAILY_DUAS.length, 1)];
    const hadith = DAILY_HADITHS[dailyIndex(DAILY_HADITHS.length, 2)];

    return (
        <Card className="overflow-hidden border-emerald-200/80 bg-white/90 shadow-xl shadow-emerald-900/5 dark:border-emerald-900/40 dark:bg-slate-900/90">
            <CardContent className="p-0">
                <div className="bg-gradient-to-br from-emerald-950 via-[#0B2545] to-teal-950 p-5 text-white">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">Today in practice</p>
                            <h2 className="mt-1 text-2xl font-bold">One calm daily rhythm</h2>
                        </div>
                        <Link to={`/share?verse=${verse.key}`} className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-emerald-50 hover:bg-white/10">
                            Share verse
                        </Link>
                    </div>
                    <p className="mt-5 text-right font-amiri text-3xl leading-[2.5] text-emerald-100" dir="rtl">{verse.arabic}</p>
                    <p className="mt-2 text-sm leading-7 text-slate-200">"{verse.text}" <span className="text-emerald-200">Quran {verse.key}</span></p>
                </div>
                <div className="grid gap-3 p-4 md:grid-cols-3">
                    <DailyTile icon={Heart} label="Dua" title={dua.title} body={dua.text} to="/duas" />
                    <DailyTile icon={Quote} label="Hadith" title={hadith.source} body={hadith.text} to={hadith.to} />
                    <DailyTile icon={GraduationCap} label="Lesson" title="Arabic foundations" body="Continue letters, harakat, and recitation practice." to="/learn-arabic" />
                </div>
            </CardContent>
        </Card>
    );
}

function DailyTile({ icon: Icon, label, title, body, to }: { icon: typeof BookOpen; label: string; title: string; body: string; to: string }) {
    return (
        <Link to={to} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-emerald-800">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <Icon className="h-4 w-4" />
                {label}
            </div>
            <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
            <p className="mt-1 line-clamp-3 text-sm leading-6 text-slate-600 dark:text-slate-400">{body}</p>
        </Link>
    );
}

// ────────────────────────────────────────────────────────────────────────────
// Email subscription card
// ────────────────────────────────────────────────────────────────────────────
function EmailSubscriptionCard({ userId, defaultEmail }: { userId: string; defaultEmail: string }) {
    const [sub, setSub] = useState<EmailSubscription | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    // The daily verse only goes to the confirmed address on the account.
    const email = defaultEmail;
    const [hour, setHour] = useState(7);
    const [timezone, setTimezone] = useState(localTz());

    useEffect(() => {
        let cancelled = false;
        getEmailSubscription(userId)
            .then((s) => {
                if (cancelled) return;
                setSub(s);
                if (s) {
                    setHour(s.delivery_hour);
                    setTimezone(s.timezone);
                }
                setLoading(false);
            })
            .catch(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    const onSave = async () => {
        const normalizedEmail = email.trim().toLowerCase();
        const normalizedTimezone = timezone.trim();
        if (!isValidEmail(normalizedEmail)) {
            toast.error("Enter a valid email address");
            return;
        }
        if (!isValidTimezone(normalizedTimezone)) {
            toast.error("Enter a valid timezone, such as America/New_York");
            return;
        }
        setSaving(true);
        try {
            const wasActive = Boolean(sub?.active);
            const s = await upsertEmailSubscription(userId, {
                email: normalizedEmail,
                delivery_hour: hour,
                timezone: normalizedTimezone,
                active: true,
            });
            setTimezone(normalizedTimezone);
            setSub(s);
            if (!wasActive && s.active) trackDailyEmailSubscription(userId);
            toast.success("Subscribed, your first verse will arrive within a day.");
        } catch (e: any) {
            toast.error(e?.message ?? "Couldn't save subscription");
        } finally {
            setSaving(false);
        }
    };

    const onUnsubscribe = async () => {
        setSaving(true);
        try {
            await deleteEmailSubscription(userId);
            setSub(null);
            toast.success("Unsubscribed from daily email.");
        } catch (e: any) {
            toast.error(e?.message ?? "Couldn't unsubscribe");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="border border-emerald-200 dark:border-emerald-900/40 bg-white dark:bg-slate-900">
            <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Mail className="h-5 w-5 text-emerald-600" />
                        <h2 className="font-semibold text-slate-900 dark:text-white">Email, a verse a day</h2>
                    </div>
                    {sub?.active && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                            <Check className="h-3.5 w-3.5" /> Subscribed
                        </span>
                    )}
                </div>

                {loading ? (
                    <div className="flex items-center gap-2 text-sm text-slate-500 py-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                    </div>
                ) : (
                    <>
                        <div className="grid gap-3 sm:grid-cols-[1fr,auto,auto]">
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                                    Email
                                </label>
                                <Input
                                    type="email"
                                    value={email}
                                    readOnly
                                    aria-label="Email on your account"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                                    Time
                                </label>
                                <Select value={String(hour)} onValueChange={(v) => setHour(parseInt(v))}>
                                    <SelectTrigger className="w-[110px]">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {HOURS.map((h) => (
                                            <SelectItem key={h} value={String(h)}>
                                                {h.toString().padStart(2, "0")}:00
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                                    Timezone
                                </label>
                                <Input
                                    value={timezone}
                                    onChange={(e) => setTimezone(e.target.value)}
                                    className="w-[180px]"
                                    placeholder="America/New_York"
                                />
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <Button onClick={onSave} disabled={saving}>
                                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                {sub ? "Update" : "Subscribe"}
                            </Button>
                            {sub && (
                                <Button variant="outline" onClick={onUnsubscribe} disabled={saving}>
                                    <Trash2 className="h-4 w-4" />
                                    Unsubscribe
                                </Button>
                            )}
                        </div>
                        {sub?.last_sent_verse && (
                            <p className="text-[11px] text-slate-500">
                                Last sent: verse {sub.last_sent_verse}
                                {sub.last_sent_at && ` · ${new Date(sub.last_sent_at).toLocaleString()}`}
                            </p>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}

// ────────────────────────────────────────────────────────────────────────────
// Push subscription card
// ────────────────────────────────────────────────────────────────────────────
function PushSubscriptionCard({ userId }: { userId: string }) {
    const [supported, setSupported] = useState<boolean | null>(null);
    const [subs, setSubs] = useState<PushSubscriptionRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
    const [hour, setHour] = useState(7);

    useEffect(() => {
        const ok = "serviceWorker" in navigator && "PushManager" in window;
        setSupported(ok);
        if (!ok) {
            setLoading(false);
            return;
        }
        (async () => {
            try {
                const reg = await navigator.serviceWorker.getRegistration();
                const existing = await reg?.pushManager.getSubscription();
                setCurrentEndpoint(existing?.endpoint ?? null);
                const rows = await listPushSubscriptions(userId);
                setSubs(rows);
            } catch (e) {
                console.warn(e);
            } finally {
                setLoading(false);
            }
        })();
    }, [userId]);

    const enable = async () => {
        if (!VAPID_PUBLIC_KEY) {
            toast.error("Push not configured yet (VAPID key missing). Coming soon.");
            return;
        }
        setBusy(true);
        try {
            const reg = await navigator.serviceWorker.register("/service-worker.js");
            await navigator.serviceWorker.ready;
            const perm = await Notification.requestPermission();
            if (perm !== "granted") {
                toast.error("Notifications permission denied.");
                return;
            }
            const sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
            });
            const json = sub.toJSON();
            const p256dh = json.keys?.p256dh as string;
            const auth = json.keys?.auth as string;
            const row = await addPushSubscription(userId, {
                endpoint: sub.endpoint,
                keys_p256dh: p256dh,
                keys_auth: auth,
                user_agent: navigator.userAgent,
                delivery_hour: hour,
                timezone: localTz(),
            });
            setCurrentEndpoint(sub.endpoint);
            setSubs((cur) => [row, ...cur.filter((r) => r.endpoint !== row.endpoint)]);
            toast.success("Push notifications enabled on this device.");
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message ?? "Couldn't enable push");
        } finally {
            setBusy(false);
        }
    };

    const disableOn = async (endpoint: string) => {
        setBusy(true);
        try {
            await removePushSubscription(userId, endpoint);
            setSubs((cur) => cur.filter((r) => r.endpoint !== endpoint));
            // If it's the current device's subscription, also unsubscribe the browser
            if (endpoint === currentEndpoint) {
                const reg = await navigator.serviceWorker.getRegistration();
                const existing = await reg?.pushManager.getSubscription();
                await existing?.unsubscribe();
                setCurrentEndpoint(null);
            }
            toast.success("Disabled on that device.");
        } catch (e: any) {
            toast.error(e?.message ?? "Couldn't disable");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Card className="border border-indigo-200 dark:border-indigo-900/40 bg-white dark:bg-slate-900">
            <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Bell className="h-5 w-5 text-indigo-600" />
                        <h2 className="font-semibold text-slate-900 dark:text-white">Push, a verse a day</h2>
                    </div>
                    {subs.some((s) => s.endpoint === currentEndpoint && s.active) && (
                        <span className="inline-flex items-center gap-1 text-xs text-indigo-600">
                            <Check className="h-3.5 w-3.5" /> This device enabled
                        </span>
                    )}
                </div>

                {loading ? (
                    <div className="flex items-center gap-2 text-sm text-slate-500">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                    </div>
                ) : !supported ? (
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        Your browser doesn't support web push. (iOS Safari requires adding to Home Screen first.)
                    </p>
                ) : (
                    <>
                        <div className="flex gap-2 items-end flex-wrap">
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                                    Time
                                </label>
                                <Select value={String(hour)} onValueChange={(v) => setHour(parseInt(v))}>
                                    <SelectTrigger className="w-[110px]">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {HOURS.map((h) => (
                                            <SelectItem key={h} value={String(h)}>
                                                {h.toString().padStart(2, "0")}:00
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button onClick={enable} disabled={busy}>
                                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
                                Enable on this device
                            </Button>
                        </div>

                        {subs.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                    Your devices
                                </p>
                                {subs.map((s) => {
                                    const ua = s.user_agent ?? "Unknown browser";
                                    const isThis = s.endpoint === currentEndpoint;
                                    return (
                                        <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                                            <div className="truncate min-w-0">
                                                <span className="text-slate-700 dark:text-slate-300 truncate block">
                                                    {ua.split("(")[0].trim() || "Device"}
                                                    {isThis && <span className="text-xs text-indigo-600 ml-1">(this one)</span>}
                                                </span>
                                                <span className="text-[11px] text-slate-400">
                                                    {s.delivery_hour.toString().padStart(2, "0")}:00 {s.timezone}
                                                </span>
                                            </div>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => disableOn(s.endpoint)}
                                                disabled={busy}
                                            >
                                                <BellOff className="h-3.5 w-3.5" /> Disable
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {!VAPID_PUBLIC_KEY && (
                            <p className="text-[11px] text-amber-600">
                                Push sender isn't configured yet on the server. The UI is live for preview;
                                enabling it will store your subscription but deliveries start once VAPID keys are set.
                            </p>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
