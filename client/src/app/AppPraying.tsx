import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, Check, HandHeart, Moon, X } from "lucide-react";
import { IconButton, TopBar, primaryButton, quietButton, softButton } from "@/app/parts";
import { useSittings } from "@/app/useSittings";
import { useScreenBars } from "@/app/useSystemBars";
import { useTheme } from "@/contexts/ThemeContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { AppExtras, hasExtras } from "@/lib/app-extras";
import { formatTime } from "@/lib/prayer";
import { currentPortion, portionTitle } from "@/lib/sittings";
import { isAndroidApp, isIosApp } from "@/lib/share-file";
import { cn } from "@/lib/utils";

const SHORTCUT = "Praying now";
const LENGTHS = [15, 20, 30];
const KEY = { until: "mq-praying-until", minutes: "mq-praying-minutes", iphone: "mq-praying-iphone" };
const read = (key: string) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const write = (key: string, value: string) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* storage blocked: lasts until the app is closed */
    }
};

/** One tap before the prayer: the phone goes quiet where it can, the screen goes calm, and the adhkar wait at the end. */
export default function AppPraying() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { pause } = usePlayer();
    const { plan, now, settings } = useSittings();
    const android = hasExtras && isAndroidApp();
    const iphone = hasExtras && isIosApp();
    const [minutes, setMinutes] = useState(() => (LENGTHS.includes(Number(read(KEY.minutes))) ? Number(read(KEY.minutes)) : 20));
    const [until, setUntil] = useState(() => Number(read(KEY.until)) || 0);
    // Opened again soon after the time ran out: carry on with the adhkar.
    const [after, setAfter] = useState(() => {
        const ended = Number(read(KEY.until)) || 0;
        return ended > 0 && ended <= Date.now() && Date.now() - ended < 45 * 60_000 && params.get("start") !== "1" && params.get("setup") !== "1";
    });
    const [allowed, setAllowed] = useState<boolean | null>(android ? null : true);
    const [shortcut, setShortcut] = useState(() => read(KEY.iphone) === "1");
    const [guide, setGuide] = useState(params.get("setup") === "1");
    const praying = until > now.getTime();
    const { theme } = useTheme();
    useScreenBars(praying ? "dark" : theme);

    const start = useCallback(
        async (length: number) => {
            pause();
            // The shortcut is made with 20 minutes.
            if (iphone && read(KEY.iphone) === "1") length = 20;
            const end = Date.now() + length * 60_000;
            write(KEY.minutes, String(length));
            write(KEY.until, String(end));
            setAfter(false);
            setUntil(end);
            if (android) await AppExtras.startQuiet({ minutes: length }).catch(() => undefined);
            else if (iphone && read(KEY.iphone) === "1") await AppExtras.runShortcut({ name: SHORTCUT, minutes: length }).catch(() => undefined);
        },
        [android, iphone, pause],
    );
    const finish = () => {
        write(KEY.until, "0");
        setUntil(0);
        setAfter(true);
        if (android) void AppExtras.endQuiet().catch(() => undefined);
    };

    // Back from the phone's settings, the permission may have changed.
    useEffect(() => {
        if (!android) return;
        const check = () => {
            if (!document.hidden) AppExtras.quietStatus().then((s) => setAllowed(s.allowed), () => setAllowed(false));
        };
        check();
        document.addEventListener("visibilitychange", check);
        return () => document.removeEventListener("visibilitychange", check);
    }, [android]);

    // The home button starts straight away once the phone is set up.
    const asked = useRef(params.get("start") === "1");
    useEffect(() => {
        if (!asked.current || allowed === null) return;
        asked.current = false;
        navigate("/praying", { replace: true });
        if (!praying && allowed && (!iphone || shortcut)) void start(minutes);
    }, [allowed, praying, iphone, shortcut, start, minutes, navigate]);

    // The time ran out while this screen was open.
    const was = useRef(praying);
    useEffect(() => {
        if (was.current && !praying && until > 0) setAfter(true);
        was.current = praying;
    }, [praying, until]);

    if (praying) {
        return (
            <div className="dark flex min-h-dvh flex-col bg-[#0b141d] px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] text-center text-[#f1f5f4]">
                <div className="flex flex-1 flex-col items-center justify-center">
                    <Moon aria-hidden className="h-12 w-12 text-[#8fd3b3]" strokeWidth={1.3} />
                    <h1 className="mt-6 text-[2.3rem] font-normal leading-tight">Praying</h1>
                    <p className="mt-2 max-w-xs text-[1.05rem] leading-snug text-[#b4c1ca]">
                        {android && allowed
                            ? `Your phone is quiet until about ${formatTime(new Date(until), Intl.DateTimeFormat().resolvedOptions().timeZone, settings.hour12)}. Alarms still ring.`
                            : iphone && shortcut
                              ? "Your shortcut turns Do Not Disturb on."
                              : "Remember to silence your phone."}
                    </p>
                </div>
                <button type="button" onClick={finish} className={cn(primaryButton, "mx-auto w-full max-w-sm")}>I have finished</button>
            </div>
        );
    }

    if (after) {
        const leave = () => write(KEY.until, "0");
        const row = "flex min-h-[4.4rem] items-center gap-4 rounded-[1.4rem] border border-[var(--app-line)] bg-[var(--app-card)] px-5 py-3 text-left";
        return (
            <div className="flex min-h-dvh flex-col px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
                <div className="flex justify-end pt-1"><IconButton icon={X} label="Close" onClick={() => { leave(); navigate("/", { replace: true }); }} /></div>
                <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3">
                    <h1 className="text-center text-[2rem] font-normal leading-tight">After the prayer</h1>
                    <p className="pb-4 text-center text-[var(--app-muted)]">{android ? "Your phone is back as it was." : iphone && shortcut ? "Do Not Disturb ends by itself, as your shortcut set it." : "You can turn your sound back on."}</p>
                    <Link to="/adhkar?routine=salah" replace onClick={leave} className={row}>
                        <HandHeart className="h-6 w-6 shrink-0 text-[var(--app-accent)]" strokeWidth={1.7} />
                        <span><span className="block text-[1.1rem] font-medium">Adhkar after prayer</span><span className="block text-[0.9rem] text-[var(--app-muted)]">Said one at a time, each with its source</span></span>
                    </Link>
                    {plan && (
                        <Link to="/read" replace onClick={leave} className={row}>
                            <BookOpen className="h-6 w-6 shrink-0 text-[var(--app-accent)]" strokeWidth={1.7} />
                            <span><span className="block text-[1.1rem] font-medium">Your reading</span><span className="block text-[0.9rem] text-[var(--app-muted)]">{portionTitle(currentPortion(plan))}</span></span>
                        </Link>
                    )}
                </div>
            </div>
        );
    }

    return (
        <>
            <TopBar title="Praying now" />
            <div className="mx-auto max-w-xl px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-3">
                <p className="text-[1.05rem] leading-relaxed">
                    {android ? "One tap before you pray. Your phone goes quiet, and its sound comes back by itself." : "One tap before you pray. Recitation stops, the screen goes calm, and the adhkar are ready when you finish."}
                </p>

                {android && allowed === false && (
                    <section className="mt-5 rounded-[1.4rem] border border-[var(--app-line)] bg-[var(--app-card)] px-5 py-4">
                        <h2 className="text-[1.35rem] font-medium leading-tight">Allow it once</h2>
                        <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">Your phone asks you to allow this. Choose Mastering Quran in the list, turn it on, then come back here. Alarms still ring while you pray.</p>
                        <button type="button" onClick={() => void AppExtras.openQuietAccess().catch(() => undefined)} className={cn(primaryButton, "mt-4 w-full")}>Open phone settings</button>
                    </section>
                )}

                {!(iphone && shortcut) && (
                    <div role="group" aria-label="How long" className="mt-5 flex gap-2">
                        {LENGTHS.map((m) => (
                            <button key={m} type="button" aria-pressed={minutes === m} onClick={() => { setMinutes(m); write(KEY.minutes, String(m)); }} className={cn("min-h-12 flex-1 rounded-full font-semibold", minutes === m ? "bg-[var(--app-mark)] text-[var(--app-deep)]" : "bg-[var(--app-soft)] text-[var(--app-muted)]")}>{m} min</button>
                        ))}
                    </div>
                )}
                <button type="button" onClick={() => void start(minutes)} className={cn(android && allowed === false ? softButton : primaryButton, "mt-4 w-full")}>{android && allowed === false ? "Begin without it" : "Begin"}</button>

                {iphone && (
                    <section className="mt-8 border-t border-[var(--app-line)] pt-5">
                        {shortcut && !guide ? (
                            <div className="flex items-center gap-3">
                                <Check className="h-5 w-5 shrink-0 text-[var(--app-accent)]" />
                                <p className="flex-1">Turns on Do Not Disturb with your shortcut</p>
                                <button type="button" onClick={() => setGuide(true)} className={cn(quietButton, "-mr-3")}>Change</button>
                            </div>
                        ) : guide ? (
                            <>
                                <h2 className="text-[1.35rem] font-medium leading-tight">Set it up once</h2>
                                <ol className="mt-3 list-decimal space-y-2.5 pl-5 leading-snug">
                                    <li>Open Shortcuts and tap the plus to make a new one.</li>
                                    <li>Add the action <b>Adjust Date</b>. Set it to add 20 minutes to Current Date.</li>
                                    <li>Add the action <b>Set Focus</b>. Tap Off so it says On. Tap Turned Off and choose Time. Then tap the time and choose Adjusted Date.</li>
                                    <li>Name the shortcut <b>{SHORTCUT}</b>.</li>
                                    <li>The first time you use it, iPhone asks for permission. Choose Always Allow.</li>
                                </ol>
                                <div className="mt-4 flex flex-wrap gap-2.5">
                                    <button type="button" onClick={() => void AppExtras.openShortcuts()} className={cn(softButton, "flex-auto")}>Open Shortcuts</button>
                                    <button type="button" onClick={() => { write(KEY.iphone, "1"); setShortcut(true); setGuide(false); }} className={cn(primaryButton, "flex-auto")}>It is ready</button>
                                </div>
                                {shortcut && <button type="button" onClick={() => { write(KEY.iphone, "0"); setShortcut(false); setGuide(false); }} className={cn(quietButton, "mt-2 w-full")}>Stop using the shortcut</button>}
                            </>
                        ) : (
                            <>
                                <h2 className="text-[1.35rem] font-medium leading-tight">Do Not Disturb with the same tap</h2>
                                <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">Apple does not let apps silence an iPhone. A shortcut you make once can do it, and this button will run it.</p>
                                <button type="button" onClick={() => setGuide(true)} className={cn(softButton, "mt-4")}>Show me how</button>
                            </>
                        )}
                    </section>
                )}
            </div>
        </>
    );
}
