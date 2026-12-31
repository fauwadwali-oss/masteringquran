import { useEffect, useRef } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { isNativePlatform } from "@/lib/api";

type Close = { current: () => void };

/** Everything open over the page, oldest first. Back closes only the last one. */
const open: Close[] = [];
let stopListening: (() => void) | null = null;
let closedAt = 0;

/** True for a moment after something over the page closes. The tap that closed it can also reach what was under it. */
export const closedJustNow = () => Date.now() - closedAt < 350;

function listen() {
    const listener = CapacitorApp.addListener("backButton", () => open.at(-1)?.current());
    return () => void listener.then((l) => l.remove());
}

/** While `active`, Android's back button calls `onBack` instead of leaving the page. */
export function useBackToClose(active: boolean, onBack: () => void) {
    const latest = useRef(onBack);
    latest.current = onBack;

    useEffect(() => {
        if (!active || !isNativePlatform()) return;
        const entry: Close = { current: () => latest.current() };
        open.push(entry);
        stopListening ??= listen();
        return () => {
            open.splice(open.indexOf(entry), 1);
            closedAt = Date.now();
            if (open.length) return;
            // With no listener left, back leaves the page as usual.
            stopListening?.();
            stopListening = null;
        };
    }, [active]);
}
