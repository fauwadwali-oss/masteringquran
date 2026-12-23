// What the home-screen widgets show: prayer times for the coming weeks and the next portion.
import { PRAYERS, addDays, timesFor, ymdInZone, type Place, type PrayerSettings } from "@/lib/prayer";
import { currentPortion, portionDetail, portionTitle, type SittingPlan } from "@/lib/sittings";

const DAYS = 31;

export function dayWidgetData(plan: SittingPlan | null, place: Place | null, settings: PrayerSettings, now = new Date()) {
    const times = [];
    if (place) {
        // From yesterday: after midnight the reading day is still yesterday's until Fajr.
        const today = ymdInZone(now, place.timeZone);
        for (let i = -1; i < DAYS; i++) {
            const ymd = addDays(today, i);
            const at = timesFor(place, settings, ymd);
            times.push({
                d: ymd.map((n) => String(n).padStart(2, "0")).join("-"),
                t: Object.fromEntries(PRAYERS.map((p) => [p, at[p].getTime()]).filter(([, ms]) => Number.isFinite(ms))),
            });
        }
    }
    const portion = plan && currentPortion(plan);
    return {
        place: place?.name ?? "",
        timeZone: place?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        hour12: settings.hour12,
        times,
        plan: plan && portion ? { prayers: plan.prayers, day: plan.day ?? "", done: plan.done, title: portionTitle(portion), detail: portionDetail(portion) } : null,
    };
}
