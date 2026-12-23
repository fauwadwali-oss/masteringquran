import { useCallback, useState } from "react";
import { loadSecondTranslation, loadTranslation, saveSecondTranslation, saveTranslation } from "@/lib/app-verses";

const SIZE_KEY = "mq-app-arabic-size";
const TAJWEED_KEY = "mq-app-tajweed";
/** Arabic sizes in rem, smallest to largest. */
export const ARABIC_SIZES = [1.8, 2.1, 2.4, 2.8, 3.3] as const;

const get = (key: string) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const set = (key: string, value: string) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* storage blocked */
    }
};

/** How verses are shown in the app's reader. */
export function useReadingChoices() {
    const [translation, setT] = useState(loadTranslation);
    const [second, setS] = useState(loadSecondTranslation);
    const [size, setZ] = useState(() => {
        const n = Number(get(SIZE_KEY) ?? 1);
        return Number.isInteger(n) && n >= 0 && n < ARABIC_SIZES.length ? n : 1;
    });
    const [tajweed, setJ] = useState(() => get(TAJWEED_KEY) === "1");
    return {
        translation,
        setTranslation: useCallback((id: string) => (saveTranslation(id), setT(id)), []),
        /** "" when there is no second translation. */
        second,
        setSecond: useCallback((id: string) => (saveSecondTranslation(id), setS(id)), []),
        /** Index into ARABIC_SIZES. */
        size,
        setSize: useCallback((n: number) => (set(SIZE_KEY, String(n)), setZ(n)), []),
        tajweed,
        setTajweed: useCallback((on: boolean) => (set(TAJWEED_KEY, on ? "1" : "0"), setJ(on)), []),
    };
}
export type ReadingChoices = ReturnType<typeof useReadingChoices>;
