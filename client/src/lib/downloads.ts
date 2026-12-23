// Recitations saved on the phone. The phone itself downloads them (URLSession on iOS, DownloadManager
// on Android), so they carry on when the app is closed. Files come straight from the recitation host
// and never pass through our own storage.
import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { isNativePlatform } from "@/lib/api";
import { fetchSurahAudio, type SurahAudio, type VerseTiming } from "@/lib/surah-audio";
import { getSurah } from "@/lib/surah-list";
import { RECITERS } from "@/lib/reciters";

export type DownloadState = "waiting" | "running" | "done" | "failed";
export interface DownloadItem {
    /** "7-67": reciter, then surah. */
    id: string;
    state: DownloadState;
    bytes: number;
    total: number;
    path?: string;
}
interface NativeList {
    items: DownloadItem[];
    free: number;
}
interface AudioDownloadsPlugin {
    start(options: { id: string; url: string; title: string; meta: string; total: number; wifiOnly: boolean }): Promise<void>;
    cancel(options: { ids: string[] }): Promise<void>;
    remove(options: { ids: string[] }): Promise<void>;
    list(): Promise<NativeList>;
    meta(options: { id: string }): Promise<{ meta: string }>;
    addListener(event: "change", handler: (list: NativeList) => void): Promise<PluginListenerHandle>;
}

const Native = registerPlugin<AudioDownloadsPlugin>("AudioDownloads");
export const canDownload = typeof window !== "undefined" && isNativePlatform() && Capacitor.isPluginAvailable("AudioDownloads");

export const downloadId = (reciter: string, surah: number) => `${reciter}-${surah}`;
export function parseDownloadId(id: string): { reciter: string; surah: number } | null {
    const m = /^(\d+)-(\d+)$/.exec(id);
    return m && RECITERS.some((r) => r.id === m[1]) && getSurah(Number(m[2])) ? { reciter: m[1], surah: Number(m[2]) } : null;
}

/** "8.5 MB", "1.2 GB" */
export function sizeText(bytes: number): string {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
    if (bytes >= 1e6) return `${bytes >= 1e7 ? Math.round(bytes / 1e6) : (bytes / 1e6).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

/** Left free on the phone after a download, so it never fills up. */
export const KEEP_FREE = 300e6;

export interface DownloadsSnapshot {
    items: ReadonlyMap<string, DownloadItem>;
    free: number;
    wifiOnly: boolean;
    ready: boolean;
}

const WANTED_KEY = "mq-downloads-wanted";
const WIFI_KEY = "mq-downloads-wifi";
const storage = {
    get(key: string) {
        try {
            return localStorage.getItem(key);
        } catch {
            return null;
        }
    },
    set(key: string, value: string) {
        try {
            localStorage.setItem(key, value);
        } catch {
            /* storage blocked */
        }
    },
};

// Asked for and not finished. Kept so a closed app picks up the ones the phone was not given yet.
const wanted = new Set<string>();
try {
    for (const id of JSON.parse(storage.get(WANTED_KEY) ?? "[]")) if (typeof id === "string" && parseDownloadId(id)) wanted.add(id);
} catch {
    /* start empty */
}
const saveWanted = () => storage.set(WANTED_KEY, JSON.stringify(Array.from(wanted)));

let native: NativeList = { items: [], free: 0 };
let wifiOnly = storage.get(WIFI_KEY) !== "off";
const refused = new Set<string>();
let snapshot: DownloadsSnapshot = { items: new Map(), free: 0, wifiOnly, ready: false };
const listeners = new Set<() => void>();

function publish(ready = snapshot.ready) {
    const items = new Map<string, DownloadItem>();
    for (const id of Array.from(wanted)) items.set(id, { id, state: refused.has(id) ? "failed" : "waiting", bytes: 0, total: 0 });
    for (const item of native.items) if (parseDownloadId(item.id)) items.set(item.id, item);
    snapshot = { items, free: native.free, wifiOnly, ready };
    listeners.forEach((l) => l());
}

function receive(list: NativeList) {
    native = list;
    let changed = false;
    for (const item of list.items) {
        if (item.state === "done" || item.state === "failed") handed.delete(item.id);
        if (item.state === "done" && wanted.delete(item.id)) changed = true;
    }
    if (changed) saveWanted();
    publish(true);
}

// ---- handing surahs to the phone, two at a time ----

export class NoSpaceError extends Error {}
let onProblem: (message: string) => void = () => undefined;
/** Where download problems are shown. */
export const onDownloadProblem = (handler: (message: string) => void) => {
    onProblem = handler;
};

const queue: string[] = [];
let active = 0;
/** Size of each file handed to the phone and not finished, so a long list never fills it up. */
const handed = new Map<string, number>();

async function hand(id: string) {
    const parsed = parseDownloadId(id);
    if (!parsed) return;
    const audio = await fetchSurahAudio(parsed.reciter, parsed.surah);
    const head = await fetch(audio.url, { method: "HEAD" }).catch(() => null);
    const total = Number(head?.headers.get("content-length")) || 0;
    if (!wanted.has(id)) return;
    let coming = 0;
    for (const item of native.items) if (item.state === "waiting" || item.state === "running") coming += Math.max(0, (item.total || handed.get(item.id) || 0) - item.bytes);
    handed.forEach((size, other) => {
        if (!native.items.some((i) => i.id === other)) coming += size;
    });
    // When the host does not say, go by the length at its highest quality, 192 kbps.
    const size = total || (audio.timings[audio.timings.length - 1]?.to ?? 0) * 24;
    if (native.free && native.free - coming - size < KEEP_FREE) throw new NoSpaceError();
    handed.set(id, size);
    await Native.start({ id, url: audio.url, title: `Surah ${getSurah(parsed.surah)!.englishName}`, meta: JSON.stringify({ v: 1, timings: audio.timings }), total, wifiOnly });
}

function pump() {
    while (active < 2 && queue.length) {
        const id = queue.shift()!;
        if (!wanted.has(id)) continue;
        active++;
        hand(id)
            .catch((e) => {
                if (e instanceof NoSpaceError) {
                    // Nothing after this one fits either.
                    for (const left of [id, ...queue.splice(0)]) wanted.delete(left);
                    saveWanted();
                    onProblem("There is not enough space on this phone for more recitations. Remove some, then try again.");
                } else if (wanted.has(id)) refused.add(id);
                handed.delete(id);
            })
            .finally(async () => {
                active--;
                publish();
                if (!queue.length && !active) {
                    await refreshDownloads();
                }
                pump();
            });
    }
}

const unfinished = (id: string) => {
    const state = native.items.find((i) => i.id === id)?.state;
    return state !== "done" && state !== "running" && state !== "waiting";
};

export function download(reciter: string, surahs: number[]): void {
    if (!canDownload) return;
    for (const surah of surahs) {
        const id = downloadId(reciter, surah);
        if (!unfinished(id) || queue.includes(id)) continue;
        refused.delete(id);
        native = { ...native, items: native.items.filter((i) => i.id !== id) };
        wanted.add(id);
        queue.push(id);
    }
    saveWanted();
    publish();
    pump();
}

/** Stops and removes surahs, finished or not. */
export async function removeDownloads(ids: string[]): Promise<void> {
    for (const id of ids) {
        wanted.delete(id);
        refused.delete(id);
        handed.delete(id);
        const at = queue.indexOf(id);
        if (at >= 0) queue.splice(at, 1);
    }
    saveWanted();
    native = { ...native, items: native.items.filter((i) => !ids.includes(i.id)) };
    publish();
    await Native.remove({ ids });
    await refreshDownloads();
}

export async function setWifiOnly(on: boolean): Promise<void> {
    wifiOnly = on;
    storage.set(WIFI_KEY, on ? "on" : "off");
    publish();
    // Anything not finished starts again under the new rule.
    const open = native.items.filter((i) => i.state === "waiting" || i.state === "running").map((i) => i.id);
    if (!open.length) return;
    await Native.cancel({ ids: open });
    native = { ...native, items: native.items.filter((i) => !open.includes(i.id)) };
    for (const id of open) {
        const parsed = parseDownloadId(id);
        if (parsed) download(parsed.reciter, [parsed.surah]);
    }
}

export async function refreshDownloads(): Promise<void> {
    if (!canDownload) return;
    try {
        receive(await Native.list());
    } catch {
        publish(true);
    }
}

let started = false;
/** Call once when the app opens. */
export async function startDownloads(): Promise<void> {
    if (!canDownload || started) return;
    started = true;
    void Native.addListener("change", receive);
    document.addEventListener("visibilitychange", () => !document.hidden && void refreshDownloads());
    await refreshDownloads();
    const resume = Array.from(wanted).filter((id) => unfinished(id));
    for (const id of resume) if (!queue.includes(id)) queue.push(id);
    pump();
}

const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
};
export const useDownloads = () => useSyncExternalStore(subscribe, () => snapshot, () => snapshot);

/** The saved copy of a surah, or null. */
export async function savedSurah(reciter: string, surah: number): Promise<SurahAudio | null> {
    if (!canDownload) return null;
    if (!snapshot.ready) await refreshDownloads();
    const id = downloadId(reciter, surah);
    const item = snapshot.items.get(id);
    if (item?.state !== "done" || !item.path) return null;
    let timings: VerseTiming[] = [];
    try {
        timings = JSON.parse((await Native.meta({ id })).meta)?.timings ?? [];
    } catch {
        /* plays without verse marks */
    }
    return { url: Capacitor.convertFileSrc(item.path), timings };
}
