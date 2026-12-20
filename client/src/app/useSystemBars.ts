import { useEffect } from "react";
import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from "@capacitor/core";

// Android draws the clock, battery and gesture line in one colour until it is told what is behind
// them. (iOS works it out from the page.)
type Tone = "dark" | "light";
interface Behind {
    top: Tone;
    bottom: Tone;
}
let theme: Tone = "light";
let screen: Partial<Behind> = {};
let applied = "";

function apply() {
    if (Capacitor.getPlatform() !== "android") return;
    const behind: Behind = { top: theme, bottom: theme, ...screen };
    const key = `${behind.top}-${behind.bottom}`;
    if (key === applied) return;
    applied = key;
    const style = (tone: Tone) => (tone === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light);
    void SystemBars.setStyle({ bar: SystemBarType.StatusBar, style: style(behind.top) }).catch(() => undefined);
    void SystemBars.setStyle({ bar: SystemBarType.NavigationBar, style: style(behind.bottom) }).catch(() => undefined);
}

/** The app's light or dark theme, used by every screen that does not say otherwise. */
export function useThemeBars(tone: Tone) {
    useEffect(() => {
        theme = tone;
        apply();
    }, [tone]);
}

/** For a screen with its own sky: what is behind the top bar, and the bottom one if it differs too. */
export function useScreenBars(top: Tone, bottom?: Tone) {
    useEffect(() => {
        screen = bottom ? { top, bottom } : { top };
        apply();
        return () => {
            screen = {};
            apply();
        };
    }, [top, bottom]);
}
