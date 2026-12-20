import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Compass, HandHeart, Headphones, BookOpen, MessageCircle, Moon, Play, Search, Sun, User, type LucideIcon } from "lucide-react";
import AppSheet from "@/app/AppSheet";
import PaceChoice from "@/app/PaceChoice";
import SkyScene, { skyNow } from "@/app/SkyScene";
import { IconButton, IconLink, primaryButton, softButton } from "@/app/parts";
import { useSittings } from "@/app/useSittings";
import LocationPicker from "@/components/LocationPicker";
import LoginModal from "@/components/LoginModal";
import { useAuth } from "@/contexts/AuthContext";
import { hijriDate } from "@/lib/hijri";
import { PRAYER_LABELS, addDays, formatTime, timesFor, type Place, type PrayerSettings } from "@/lib/prayer";
import { SITTING_PRAYERS, currentPortion, loadReadingPlace, portionDetail, portionTitle, type SittingDay } from "@/lib/sittings";
import { getSurah } from "@/lib/surah-list";
import { cn } from "@/lib/utils";

export const PACE_SKIPPED = "mq-pace-skipped";
export const paceSkipped = () => {
    try {
        return localStorage.getItem(PACE_SKIPPED) === "1";
    } catch {
        return false;
    }
};

/** "42 minutes", "2 hours 5 minutes" */
export function waitText(ms: number): string {
    const total = Math.max(1, Math.ceil(ms / 60_000));
    const [h, m] = [Math.floor(total / 60), total % 60];
    const part = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? "" : "s"}` : "");
    return [part(h, "hour"), part(m, "minute")].filter(Boolean).join(" ");
}

/** What comes next in the day: sunrise after Fajr, otherwise the next prayer. */
export function nextTime(day: SittingDay, place: Place, settings: PrayerSettings, now: Date): { label: string; at: Date } {
    const { times } = day;
    if (now < times.sunrise) return { label: "The sun rises", at: times.sunrise };
    const next = SITTING_PRAYERS.find((p) => times[p] > now);
    if (next) return { label: `${PRAYER_LABELS[next]} is`, at: times[next] };
    const [y, m, d] = day.key.split("-").map(Number);
    return { label: "Fajr is", at: timesFor(place, settings, addDays([y, m, d], 1)).fajr };
}

const SHORTCUTS: Record<"morning" | "noon" | "evening" | "night", [LucideIcon, string, string][]> = {
    morning: [[Sun, "Morning adhkar", "/adhkar?routine=morning"], [HandHeart, "Duas", "/duas"]],
    noon: [[HandHeart, "Duas", "/duas"], [Compass, "Qibla", "/qibla"], [MessageCircle, "Ask Wali", "/ask"]],
    evening: [[Moon, "Evening adhkar", "/adhkar?routine=evening"], [HandHeart, "Duas", "/duas"]],
    night: [[BookOpen, "Keep reading", "/read"], [Headphones, "Recitation", "/playlists"]],
};

export default function AppHome() {
    const { user } = useAuth();
    const { plan, place, setPlace, settings, now, day, done, open, upcoming, complete } = useSittings();
    const [cityOpen, setCityOpen] = useState(false);
    const [loginOpen, setLoginOpen] = useState(false);

    if (!plan && !paceSkipped()) return <PaceChoice />;

    const sky = skyNow(day, place, now);
    const clock = (d: Date) => formatTime(d, place?.timeZone ?? "UTC", settings.hour12).replace(/\s?[AP]M$/i, "");
    const next = day && place ? nextTime(day, place, settings, now) : null;
    const ink = sky.lightText ? "#ffffff" : "#12303d";
    const soft = sky.lightText ? "rgba(255,255,255,0.88)" : "#274855";
    const hijri = hijriDate(now, place?.timeZone)?.replace(/ \d+ AH$/, "") ?? "";
    const finished = Boolean(plan && complete);
    // Finishing early in the day is not bedtime.
    const bedtime = finished && (!day || day.current === "isha");
    const part = bedtime ? "night" : !day || day.current === "dhuhr" ? "noon" : day.current === "fajr" ? "morning" : "evening";

    return (
        <div className={cn("relative min-h-screen bg-[var(--app-paper)] text-[var(--app-ink)]", sky.night && "dark app-night")}>
            <SkyScene day={day} place={place} now={now} chosen={plan?.prayers ?? []} done={done} />

            <div className="relative mx-auto max-w-xl">
                <div className="h-[calc(260px+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)]" style={{ color: ink }}>
                    <div className="flex items-center pl-5 pr-2 pt-1">
                        <button type="button" onClick={() => setCityOpen(true)} className="min-h-11 min-w-0 flex-1 truncate text-left text-[0.9rem] font-medium" style={{ color: soft }}>
                            {place ? `${place.name} · ` : ""}
                            {hijri}
                            <span className="sr-only">, change city</span>
                        </button>
                        <IconLink icon={Search} label="Search" to="/search" />
                        {user ? <IconLink icon={User} label="Account" to="/account" /> : <IconButton icon={User} label="Sign in" onClick={() => setLoginOpen(true)} />}
                    </div>
                    <div className="px-5">
                        <h1 className="text-[clamp(1.6rem,8.6vw,2.2rem)] font-normal leading-[1.1]">
                            {finished ? "That’s today’s reading" : next ? `${next.label} at ${clock(next.at)}` : "Assalamu alaikum"}
                        </h1>
                        {next ? (
                            <p className="mt-1 text-base" style={{ color: soft }}>
                                {finished ? `${next.label} at ${clock(next.at)}` : `in ${waitText(next.at.getTime() - now.getTime())}`}
                            </p>
                        ) : (
                            <button type="button" onClick={() => setCityOpen(true)} className="mt-3 min-h-11 rounded-full bg-white px-5 text-base font-semibold text-[#12352b]">
                                Choose your city
                            </button>
                        )}
                    </div>
                </div>

                {day && (
                    <Link to="/prayer-times" aria-label="Prayer times" className="mx-2 mt-6 flex rounded-2xl py-1">
                        {SITTING_PRAYERS.map((p) => {
                            const isNext = day.times[p] > now && SITTING_PRAYERS.find((x) => day.times[x] > now) === p;
                            return (
                                <span key={p} className={cn("flex min-w-0 flex-1 flex-col items-center text-[0.82rem] leading-snug", isNext ? "font-bold" : "font-medium text-[var(--app-muted)]")}>
                                    <span>{PRAYER_LABELS[p]}</span>
                                    <span className="text-[0.9rem]">{clock(day.times[p])}</span>
                                    <span className="mt-0.5 h-4 text-[var(--app-accent)]">{done.includes(p) && <Check className="h-4 w-4" aria-label="read" />}</span>
                                </span>
                            );
                        })}
                    </Link>
                )}

                <div className="space-y-3 px-4 pb-6 pt-3">
                    <ReadingCard plan={plan} open={open} upcoming={upcoming} complete={finished} bedtime={bedtime} hasTimes={day !== null} />

                    <div className="flex flex-wrap gap-2.5">
                        {SHORTCUTS[part].map(([Icon, label, to]) => (
                            <Link key={to} to={to} className="flex min-h-[3.1rem] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[var(--app-soft)] px-3 text-[0.95rem] font-semibold text-[var(--app-deep)]">
                                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
                                {label}
                            </Link>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-x-3 px-1 text-[0.9rem] text-[var(--app-muted)]">
                        <span>{plan ? `Today: ${done.length} of ${plan.prayers.length} ${plan.prayers.length === 1 ? "portion" : "portions"}` : "Read at your own pace"}</span>
                        <Link to="/pace" className="inline-flex min-h-11 items-center font-semibold text-[var(--app-accent)]">
                            {plan ? "Change pace" : "Choose a daily pace"}
                        </Link>
                    </div>
                </div>
            </div>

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

function ReadingCard({ plan, open, upcoming, complete, bedtime, hasTimes }: { plan: ReturnType<typeof useSittings>["plan"]; open: ReturnType<typeof useSittings>["open"]; upcoming: ReturnType<typeof useSittings>["upcoming"]; complete: boolean; bedtime: boolean; hasTimes: boolean }) {
    let kicker: string;
    let title: string;
    let detail: string;
    let actions;
    const listen = (to: string) => (
        <Link to={to} className={softButton}>
            <Play className="h-4 w-4 fill-current" /> Listen
        </Link>
    );

    if (!plan) {
        const at = loadReadingPlace();
        kicker = at ? "Where you left off" : "Begin";
        title = at ? `${getSurah(at.surah)?.englishName}, verse ${at.ayah}` : "Read the Quran";
        detail = at ? "Your place is saved on this phone" : "Choose any surah, juz or page";
        actions = (
            <Link to={at ? `/quran/${at.surah}/${at.ayah}` : "/quran"} className={cn(primaryButton, "flex-1")}>
                {at ? "Continue" : "Open the Quran"}
            </Link>
        );
    } else if (complete && !bedtime) {
        kicker = "All read for today";
        title = `Next, ${portionTitle(currentPortion(plan))}`;
        detail = "It is ready whenever you are";
        actions = (
            <Link to="/read" className={cn(softButton, "flex-1")}>
                Keep reading
            </Link>
        );
    } else if (complete) {
        kicker = "Before you sleep";
        title = "Adhkar for the night";
        detail = "Said one at a time, each with its source";
        actions = (
            <Link to="/adhkar?routine=sleep" className={cn(primaryButton, "flex-1")}>
                Begin
            </Link>
        );
    } else {
        const portion = currentPortion(plan);
        kicker = open && hasTimes ? `A little after ${PRAYER_LABELS[open]}` : upcoming ? `Next, after ${PRAYER_LABELS[upcoming]}` : "Your reading";
        title = portionTitle(portion);
        detail = plan.at ? `${portionDetail(portion)} · you are at verse ${plan.at.ayah}` : portionDetail(portion);
        actions = (
            <>
                <Link to="/read" className={cn(open ? primaryButton : softButton, "flex-1")}>
                    {plan.at ? "Continue" : open ? "Read" : "Read it now"}
                </Link>
                {listen("/read?listen=1")}
            </>
        );
    }

    return (
        <section className="rounded-[1.4rem] border border-[var(--app-line)] bg-[var(--app-card)] px-5 py-[1.1rem]">
            <p className="text-[0.9rem] font-semibold text-[var(--app-accent)]">{kicker}</p>
            <h2 className="mt-1 text-[1.65rem] font-medium leading-[1.15]">{title}</h2>
            <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">{detail}</p>
            <div className="mt-4 flex flex-wrap gap-2.5">{actions}</div>
        </section>
    );
}
