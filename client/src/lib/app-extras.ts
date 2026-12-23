// Small things only the phone can do: fill the home-screen widgets and quiet the phone for prayer.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { isNativePlatform } from "@/lib/api";

export interface QuietStatus {
    /** Android: the reader has allowed this app to use Do Not Disturb. */
    allowed: boolean;
    /** When the quiet ends (ms), or 0. */
    until: number;
}
interface AppExtrasPlugin {
    saveWidgets(options: { data: string }): Promise<void>;
    // Android
    quietStatus(): Promise<QuietStatus>;
    openQuietAccess(): Promise<void>;
    startQuiet(options: { minutes: number }): Promise<QuietStatus>;
    endQuiet(): Promise<QuietStatus>;
    // iPhone
    openShortcuts(): Promise<{ opened: boolean }>;
    runShortcut(options: { name: string; minutes: number }): Promise<{ opened: boolean }>;
}

export const AppExtras = registerPlugin<AppExtrasPlugin>("AppExtras");
export const hasExtras = typeof window !== "undefined" && isNativePlatform() && Capacitor.isPluginAvailable("AppExtras");
