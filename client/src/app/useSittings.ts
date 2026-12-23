import { useCallback, useEffect, useMemo, useState } from "react";
import { defaultSettings, loadPlace, loadSettings, savePlace, saveSettings, type Place } from "@/lib/prayer";
import {
    doneOn, loadPlan, localDayKey, nextSitting, openSitting, savePlan, sittingDay,
    type SittingPlan, type SittingPrayer,
} from "@/lib/sittings";

const CHANGED = "mq-sittings-changed";

/** The reader's plan, city and where they are in the day. Updates each minute and when the app is reopened. */
export function useSittings() {
    const [plan, setPlanState] = useState<SittingPlan | null>(loadPlan);
    const [place, setPlaceState] = useState<Place | null>(loadPlace);
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const tick = () => setNow(new Date());
        const reread = () => {
            setPlanState(loadPlan());
            setPlaceState((now) => loadPlace() ?? now);
            tick();
        };
        const timer = setInterval(tick, 20_000);
        const onVisible = () => !document.hidden && reread();
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener(CHANGED, reread);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener(CHANGED, reread);
        };
    }, []);

    const setPlan = useCallback((next: SittingPlan) => {
        savePlan(next);
        setPlanState(next);
        window.dispatchEvent(new Event(CHANGED));
    }, []);

    const setPlace = useCallback((next: Place) => {
        savePlace(next);
        if (!loadSettings()) saveSettings(defaultSettings(next.countryCode));
        setPlaceState(next);
        window.dispatchEvent(new Event(CHANGED));
    }, []);

    const settings = useMemo(() => loadSettings() ?? defaultSettings(place?.countryCode), [place]);
    const minute = Math.floor(now.getTime() / 60_000);
    const day = useMemo(() => (place ? sittingDay(place, settings, now) : null), [place, settings, minute]);
    const dayKey = day?.key ?? localDayKey(now);

    const state = useMemo(() => {
        if (!plan) return { done: [] as SittingPrayer[], open: null, upcoming: null, complete: false };
        const done = doneOn(plan, dayKey);
        // Without a city there are no times, so the portions are simply taken in order.
        const open = day ? openSitting(plan, day.current) : (plan.prayers.find((p) => !done.includes(p)) ?? null);
        const upcoming = day ? nextSitting(plan, day.current) : null;
        const openUnread = open && !done.includes(open) ? open : null;
        return { done, open: openUnread, upcoming, complete: !openUnread && !upcoming };
    }, [plan, day, dayKey]);

    return {
        plan, setPlan, place, setPlace, settings, now, day, dayKey,
        /** Prayers whose portion was read today. */
        done: state.done,
        /** The prayer whose portion is waiting to be read now, or null when it is read or none has come in. */
        open: state.open,
        /** The next chosen prayer still to come today. */
        upcoming: state.upcoming,
        /** True when nothing is left to read today. */
        complete: state.complete,
    };
}
