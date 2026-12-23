import { useEffect } from "react";
import { AppExtras, hasExtras } from "@/lib/app-extras";
import { dayWidgetData } from "@/lib/day-widgets";
import { defaultSettings, loadPlace, loadSettings } from "@/lib/prayer";
import { loadPlan } from "@/lib/sittings";

let sent = "";
function send() {
    try {
        const place = loadPlace();
        const data = JSON.stringify(dayWidgetData(loadPlan(), place, loadSettings() ?? defaultSettings(place?.countryCode)));
        if (data === sent) return;
        sent = data;
        AppExtras.saveWidgets({ data }).catch(() => {
            sent = "";
        });
    } catch {
        /* the widgets keep what they have */
    }
}

/** Keeps the home-screen widgets in step: on each new screen, and when the app is opened or left. */
export function useDayWidgets(pathname: string) {
    useEffect(() => {
        if (hasExtras) send();
    }, [pathname]);
    useEffect(() => {
        if (!hasExtras) return;
        document.addEventListener("visibilitychange", send);
        window.addEventListener("mq-sittings-changed", send);
        return () => {
            document.removeEventListener("visibilitychange", send);
            window.removeEventListener("mq-sittings-changed", send);
        };
    }, []);
}
