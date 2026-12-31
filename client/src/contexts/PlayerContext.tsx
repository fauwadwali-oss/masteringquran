import { isAndroidApp } from "@/lib/share-file";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { claimAudioFocus, onAudioFocusLost } from "@/lib/audio-focus";
import {
    setNowPlayingHandler,
    setNowPlayingMetadata,
    setNowPlayingPosition,
    setNowPlayingState,
    type NowPlayingAction,
    type NowPlayingHandler,
} from "@/lib/now-playing";
import { chapterAudioId, DEFAULT_RECITER, reciterName, RECITERS, verseAudioId } from "@/lib/reciters";
import { isAppShell } from "@/lib/app-shell";
import { savedSurah } from "@/lib/downloads";
import { SPEEDS, fetchSurahAudio, rangeBounds, saveListenPlace, timingAt, type ListenPlace, type VerseRange, type VerseTiming } from "@/lib/surah-audio";
import { getSurah, type SurahInfo } from "@/lib/surah-list";
import {
    buildOrder,
    applyEdit,
    loadDeleted,
    loadPlaylists,
    mergeWithAccount,
    payloadKey,
    saveDeleted,
    nextPosition,
    savePlaylists,
    skipBack,
    skipForward,
    translationAudioUrl,
    isTranslationVoice,
    TRANSLATION_VOICES,
    type ListenMode,
    type Playlist,
    type RepeatMode,
    type TranslationVoice,
} from "@/lib/playlists";
import { deletePlaylists, listPlaylists, upsertPlaylists } from "@/lib/queries/playlists";

// One audio element for the whole app, so a playlist keeps playing while the
// reader moves between pages, and the lock screen has a single thing to control.

interface Segment {
    url: string;
    kind: "arabic" | "translation";
    ayah?: number;
    /** Verses picked in the reader can span surahs (juz, page). */
    surah?: number;
    /** Verse times inside a whole-surah file (the apps only). */
    timings?: VerseTiming[];
    /** Played from a file saved on the phone. */
    saved?: boolean;
}

/** When to stop by itself: at a time, or when this surah ends. */
export type SleepTimer = { at: number } | "surah" | null;

/** A playlist, one whole surah, or the verses open in the reader. */
export type PlayerSource = "playlist" | "surah" | "verses";

export interface ReaderVerse {
    surah: number;
    ayah: number;
    url: string;
}

interface Session {
    /** The voice this session was started with. */
    reciter: string;
    source: PlayerSource;
    playlistId: string;
    playlistName: string;
    surahs: number[];
    mode: ListenMode;
    voice: TranslationVoice;
    order: number[];
    pos: number;
    segments: Segment[];
    seg: number;
}

export type PlayerStatus = "idle" | "loading" | "playing" | "paused";

export interface NowPlaying {
    reciter: string;
    source: PlayerSource;
    playlistId: string;
    playlistName: string;
    surah: SurahInfo;
    mode: ListenMode;
    voice: TranslationVoice;
    /** Position in play order, from 0. */
    pos: number;
    total: number;
    /** Set in the verse-by-verse modes. */
    ayah?: number;
    kind: Segment["kind"];
    timings: VerseTiming[];
    saved: boolean;
}

interface PlayerContextValue {
    // Playlists
    playlists: Playlist[];
    playlistsReady: boolean;
    setPlaylists: (fn: (list: Playlist[]) => Playlist[]) => void;
    // Settings
    reciter: string;
    setReciter: (id: string) => void;
    repeat: RepeatMode;
    cycleRepeat: () => void;
    shuffle: boolean;
    toggleShuffle: () => void;
    // Playback
    status: PlayerStatus;
    nowPlaying: NowPlaying | null;
    audio: HTMLAudioElement | null;
    playPlaylist: (playlist: Playlist, startIndex?: number) => void;
    /** Plays one surah. With `goOn`, the surahs after it follow. */
    playSurah: (surah: number, options?: { goOn?: boolean }) => void;
    /** Goes back to where the listener stopped. */
    resume: (place: ListenPlace) => void;
    speed: number;
    setSpeed: (speed: number) => void;
    sleep: SleepTimer;
    setSleep: (timer: SleepTimer) => void;
    /** Verses of the current surah to repeat, or null. */
    range: VerseRange | null;
    setRange: (range: VerseRange | null) => void;
    seek: (seconds: number) => void;
    playVerses: (verses: ReaderVerse[], startIndex: number) => void;
    /** Whether reader verses run on to the next one. */
    continuous: boolean;
    setContinuous: (on: boolean) => void;
    /** True while the reader's own verse bar shows what is playing, so the mini player steps aside. */
    readerBar: boolean;
    setReaderBar: (on: boolean) => void;
    toggle: () => void;
    pause: () => void;
    next: () => void;
    previous: () => void;
    stop: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const SETTINGS_KEY = "mq-player-settings";

function readSettings() {
    try {
        const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
        return {
            reciter: RECITERS.some((r) => r.id === s.reciter) ? (s.reciter as string) : DEFAULT_RECITER,
            repeat: (["off", "all", "one"].includes(s.repeat) ? s.repeat : "off") as RepeatMode,
            shuffle: s.shuffle === true,
            speed: SPEEDS.includes(s.speed) ? (s.speed as number) : 1,
        };
    } catch {
        return { reciter: DEFAULT_RECITER, repeat: "off" as RepeatMode, shuffle: false, speed: 1 };
    }
}

const normalizeAudioUrl = (url: string) =>
    url.startsWith("http") ? url : url.startsWith("//") ? `https:${url}` : `https://verses.quran.com/${url}`;

const segmentCache = new Map<string, Segment[]>();
/** Saved files that would not play this session: the online copy is used instead. */
const brokenFiles = new Set<string>();
/** Playlists made before signing in are kept on the phone under this name. */
const GUEST = "guest";

async function fetchSegments(surah: number, mode: ListenMode, reciter: string, voice: TranslationVoice): Promise<Segment[]> {
    // A file saved on the phone always comes first, so it plays without a connection.
    if (mode === "arabic" && !brokenFiles.has(`${reciter}-${surah}`)) {
        const saved = await savedSurah(reciter, surah);
        if (saved) return [{ url: saved.url, kind: "arabic", timings: saved.timings, saved: true }];
    }
    const key = `${surah}|${mode}|${reciter}|${voice}`;
    const cached = segmentCache.get(key);
    if (cached) return cached;

    let segments: Segment[];
    if (mode === "arabic" && isAppShell) {
        const { url, timings } = await fetchSurahAudio(reciter, surah);
        segments = [{ url, kind: "arabic", timings }];
    } else if (mode === "arabic") {
        const r = await fetch(`https://api.quran.com/api/v4/chapter_recitations/${chapterAudioId(reciter)}/${surah}`);
        if (!r.ok) throw new Error(`chapter audio ${r.status}`);
        const url = (await r.json())?.audio_file?.audio_url;
        if (!url) throw new Error("no chapter audio");
        segments = [{ url: normalizeAudioUrl(url), kind: "arabic" }];
    } else {
        const ayahs = getSurah(surah)?.ayahs ?? 0;
        let arabic: string[] = [];
        if (mode === "arabic-translation") {
            const r = await fetch(`https://api.quran.com/api/v4/recitations/${verseAudioId(reciter)}/by_chapter/${surah}?per_page=300`);
            if (!r.ok) throw new Error(`verse audio ${r.status}`);
            const files: { verse_key: string; url: string }[] = (await r.json())?.audio_files ?? [];
            arabic = Array.from({ length: ayahs }, (_, i) => {
                const f = files.find((x) => x.verse_key === `${surah}:${i + 1}`);
                return f?.url ? normalizeAudioUrl(f.url) : "";
            });
        }
        segments = [];
        for (let ayah = 1; ayah <= ayahs; ayah++) {
            if (mode === "arabic-translation" && arabic[ayah - 1]) segments.push({ url: arabic[ayah - 1], kind: "arabic", ayah });
            segments.push({ url: translationAudioUrl(voice, surah, ayah), kind: "translation", ayah });
        }
    }
    segmentCache.set(key, segments);
    return segments;
}


export function PlayerProvider({ children }: { children: ReactNode }) {
    const { user } = useAuth();
    const userId = user?.id ?? null;

    // ── Playlists ────────────────────────────────────────────────────────────
    const [playlists, setPlaylistsState] = useState<Playlist[]>([]);
    const [playlistsReady, setPlaylistsReady] = useState(false);
    const playlistsRef = useRef<Playlist[]>([]);
    const activeUser = useRef<string | null>(null);
    // Account reads and writes run one at a time, in order, so a slow request
    // can never land after a newer one.
    const syncChain = useRef<Promise<void>>(Promise.resolve());

    const commit = useCallback((uid: string, list: Playlist[]) => {
        if (activeUser.current !== uid) return;
        playlistsRef.current = list;
        setPlaylistsState(list);
        savePlaylists(uid, list);
    }, []);

    /** Uploads unsaved changes and pending deletes. Failures are retried on the next change or load. */
    const flush = useCallback((uid: string) => {
        if (uid === GUEST) return;
        syncChain.current = syncChain.current.then(async () => {
            if (activeUser.current !== uid) return;
            const pending = playlistsRef.current.filter((p) => !p.synced);
            const deleted = loadDeleted(uid);
            if (!pending.length && !deleted.length) return;
            try {
                await upsertPlaylists(uid, pending);
                await deletePlaylists(uid, deleted);
            } catch {
                return;
            }
            if (activeUser.current !== uid) return;
            const sent = new Map(pending.map((p) => [p.id, payloadKey(p)]));
            commit(uid, playlistsRef.current.map((p) => (!p.synced && sent.get(p.id) === payloadKey(p) ? { ...p, synced: true } : p)));
            saveDeleted(uid, loadDeleted(uid).filter((id) => !deleted.includes(id)));
        });
    }, [commit]);

    useEffect(() => {
        activeUser.current = userId ?? (isAppShell ? GUEST : null);
        playlistsRef.current = [];
        setPlaylistsState([]);
        setPlaylistsReady(false);
        const uid = activeUser.current;
        if (!uid) return;
        // Playlists made on this phone before signing in move into the account.
        const made = userId && isAppShell ? loadPlaylists(GUEST) : [];
        commit(uid, [...loadPlaylists(uid), ...made.map((p) => ({ ...p, synced: false }))]);
        if (made.length) savePlaylists(GUEST, []);
        setPlaylistsReady(true);
        if (uid === GUEST) return;
        syncChain.current = syncChain.current.then(async () => {
            if (activeUser.current !== uid) return;
            try {
                const rows = await listPlaylists(uid);
                if (activeUser.current !== uid) return;
                const remote: Playlist[] = rows.map((r) => ({
                    id: r.id,
                    name: r.name,
                    surahs: r.surahs ?? [],
                    mode: r.mode,
                    voice: isTranslationVoice(r.voice) ? r.voice : "en",
                    createdAt: Date.parse(r.created_at) || Date.now(),
                }));
                commit(uid, mergeWithAccount(playlistsRef.current, remote, loadDeleted(uid)));
            } catch {
                // Offline, or the account copy is unavailable: keep the device copy.
            }
        });
        flush(uid);
    }, [userId, commit, flush]);

    const setPlaylists = useCallback((fn: (list: Playlist[]) => Playlist[]) => {
        const uid = activeUser.current;
        if (!uid) return;
        const before = playlistsRef.current;
        const after = fn(before);
        if (after === before) return;
        const { list, removed } = applyEdit(before, after);
        if (removed.length && uid !== GUEST) saveDeleted(uid, Array.from(new Set([...loadDeleted(uid), ...removed])));
        commit(uid, list);
        flush(uid);
    }, [commit, flush]);

    // ── Settings ─────────────────────────────────────────────────────────────
    const [settings, setSettings] = useState(readSettings);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    useEffect(() => {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        } catch {
            // ignore
        }
    }, [settings]);

    // ── Playback ─────────────────────────────────────────────────────────────
    const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const session = useRef<Session | null>(null);
    const loadToken = useRef(0);
    // Bumped on every new source, so a late play() rejection or ended event from an old one is ignored.
    const playGen = useRef(0);
    // What the reader asked for, as opposed to what the audio element is doing:
    // a WebView can pause audio by itself when the app goes to the background.
    const wantPlay = useRef(false);
    const loading = useRef(false);
    const [status, setStatus] = useState<PlayerStatus>("idle");
    const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
    // On unless the reader turned it off; their choice is remembered.
    const [continuous, setContinuousState] = useState(() => {
        try {
            return localStorage.getItem("mq-auto-play") !== "off";
        } catch {
            return true;
        }
    });
    const continuousRef = useRef(continuous);
    const setContinuous = useCallback((on: boolean) => {
        try {
            localStorage.setItem("mq-auto-play", on ? "on" : "off");
        } catch {
            /* storage blocked */
        }
        continuousRef.current = on;
        setContinuousState(on);
    }, []);
    const [readerBar, setReaderBar] = useState(false);
    // Holds the next file so a locked phone never waits on the network between verses.
    const preloader = useRef<HTMLAudioElement | null>(null);

    const [sleep, setSleepState] = useState<SleepTimer>(null);
    const sleepRef = useRef<SleepTimer>(null);
    /** Set once the sleep time has passed: where the verse being recited ends (ms). */
    const sleepStop = useRef<number | null>(null);
    const setSleep = useCallback((timer: SleepTimer) => {
        sleepRef.current = timer;
        sleepStop.current = null;
        setSleepState(timer);
    }, []);
    const [range, setRangeState] = useState<VerseRange | null>(null);
    const rangeRef = useRef<VerseRange | null>(null);
    const setRangeOnly = useCallback((next: VerseRange | null) => {
        rangeRef.current = next;
        setRangeState(next);
    }, []);
    /** Where to start once the next file is ready: seconds, or a verse when the reciter has changed. */
    const startAt = useRef<{ seconds?: number; ayah?: number } | null>(null);

    const publish = useCallback(() => {
        const s = session.current;
        if (!s) {
            setNowPlaying(null);
            return;
        }
        const segment = s.segments[s.seg];
        const surah = getSurah(segment?.surah ?? s.surahs[s.order[s.pos]])!;
        setNowPlaying({
            reciter: s.reciter,
            source: s.source,
            playlistId: s.playlistId,
            playlistName: s.playlistName,
            surah,
            mode: s.mode,
            voice: s.voice,
            pos: s.pos,
            total: s.order.length,
            ayah: segment?.ayah,
            kind: segment?.kind ?? (s.mode === "translation" ? "translation" : "arabic"),
            timings: segment?.timings ?? [],
            saved: segment?.saved === true,
        });
    }, []);

    // iOS suspends the app soon after audio stops, so what comes next is fetched early.
    const prepareNext = useCallback(() => {
        const s = session.current;
        if (!s) return;
        const upcoming = s.segments[s.seg + 1];
        if (upcoming) {
            if (s.source === "verses" && !continuousRef.current) return;
            preloader.current ??= new Audio();
            preloader.current.preload = "auto";
            if (preloader.current.src !== upcoming.url) preloader.current.src = upcoming.url;
            return;
        }
        if (s.source === "verses" || s.order.length < 2) return;
        const pos = nextPosition(s.pos, s.order.length, settingsRef.current.repeat);
        if (pos === null || pos === s.pos) return;
        void fetchSegments(s.surahs[s.order[pos]], s.mode, s.reciter, s.voice).catch(() => undefined);
    }, []);

    const playSegment = useCallback((index: number) => {
        const s = session.current;
        const el = audioRef.current;
        if (!s || !el || !s.segments[index]) return;
        s.seg = index;
        sleepStop.current = null;
        const gen = ++playGen.current;
        wantPlay.current = true;
        el.src = s.segments[index].url;
        // A new source goes back to the default speed.
        el.defaultPlaybackRate = settingsRef.current.speed;
        el.playbackRate = settingsRef.current.speed;
        claimAudioFocus("playlist");
        el.play().catch((e) => {
            if (gen === playGen.current && e?.name !== "AbortError") setStatus("paused");
        });
        publish();
        prepareNext();
    }, [publish, prepareNext]);

    const loadTrack = useCallback(async (pos: number) => {
        const s = session.current;
        if (!s) return;
        const token = ++loadToken.current;
        const surahNumber = s.surahs[s.order[pos]];
        setRangeOnly(null);
        s.pos = pos;
        s.segments = [];
        s.seg = 0;
        playGen.current++;
        wantPlay.current = true;
        loading.current = true;
        audioRef.current?.pause();
        setStatus("loading");
        publish();
        try {
            const segments = await fetchSegments(surahNumber, s.mode, s.reciter, s.voice);
            if (token !== loadToken.current || session.current !== s) return;
            loading.current = false;
            s.segments = segments;
            // Paused while this was loading: stay paused.
            // Verse-by-verse lists continue at the verse, not inside a file.
            const from = startAt.current?.ayah && segments[0]?.ayah ? segments.findIndex((x) => x.ayah === startAt.current?.ayah) : 0;
            if (segments[0]?.ayah) startAt.current = null;
            if (wantPlay.current) playSegment(Math.max(0, from));
            else {
                s.seg = Math.max(0, from);
                publish();
            }
        } catch {
            if (token !== loadToken.current) return;
            loading.current = false;
            wantPlay.current = false;
            setStatus("paused");
            setNowPlayingState("paused");
            toast.error(`Could not load ${getSurah(surahNumber)?.englishName ?? "this surah"}. Check your connection and try again.`);
        }
    }, [playSegment, publish, setRangeOnly]);

    /** True when the audio element is playing what the session expects, not a leftover source. */
    const isCurrentSource = useCallback(() => {
        const s = session.current;
        const el = audioRef.current;
        return !!s && !!el && s.segments.length > 0 && el.src === s.segments[s.seg]?.url;
    }, []);

    const handleEnded = useCallback(() => {
        const s = session.current;
        if (!s || !isCurrentSource()) return;
        const lastSegment = s.seg + 1 >= s.segments.length;
        const timer = sleepRef.current;
        if (timer && (timer === "surah" ? lastSegment && s.source !== "verses" : Date.now() >= timer.at)) {
            setSleep(null);
            wantPlay.current = false;
            // What comes next is ready for the next time Play is pressed.
            if (!lastSegment) s.seg++;
            else if (s.source !== "verses") {
                const after = isAppShell ? nextPosition(s.pos, s.order.length, settingsRef.current.repeat) : null;
                s.seg = 0;
                if (after !== null && after !== s.pos) {
                    s.pos = after;
                    s.segments = [];
                    setRangeOnly(null);
                }
            }
            setStatus("paused");
            setNowPlayingState("paused");
            publish();
            return;
        }
        if (rangeRef.current && s.segments[s.seg].timings?.length) {
            startAt.current = { ayah: rangeRef.current.from };
            playSegment(s.seg);
            return;
        }
        if (!lastSegment && (s.source !== "verses" || continuousRef.current)) {
            playSegment(s.seg + 1);
            return;
        }
        const next = s.source === "playlist" || (isAppShell && s.source === "surah") ? nextPosition(s.pos, s.order.length, settingsRef.current.repeat) : null;
        if (next === null) {
            wantPlay.current = false;
            setStatus("paused");
            setNowPlayingState("paused");
            if (s.source !== "verses") s.seg = 0;
            publish();
            return;
        }
        if (next === s.pos) playSegment(0);
        else void loadTrack(next);
    }, [isCurrentSource, loadTrack, playSegment, publish, setRangeOnly, setSleep]);

    const playPlaylist = useCallback((playlist: Playlist, startIndex = 0) => {
        if (!playlist.surahs.length) return;
        startAt.current = null;
        const start = Math.min(Math.max(0, startIndex), playlist.surahs.length - 1);
        const order = buildOrder(playlist.surahs.length, settingsRef.current.shuffle, start);
        session.current = {
            source: "playlist",
            reciter: settingsRef.current.reciter,
            playlistId: playlist.id,
            playlistName: playlist.name,
            surahs: [...playlist.surahs],
            mode: playlist.mode,
            voice: playlist.voice,
            order,
            pos: 0,
            segments: [],
            seg: 0,
        };
        void loadTrack(settingsRef.current.shuffle ? 0 : start);
    }, [loadTrack]);

    const playSurah = useCallback((surah: number, { goOn = false }: { goOn?: boolean } = {}) => {
        if (!getSurah(surah)) return;
        startAt.current = null;
        const surahs = goOn ? Array.from({ length: 114 }, (_, i) => i + 1) : [surah];
        session.current = {
            source: "surah", reciter: settingsRef.current.reciter, playlistId: "", playlistName: goOn ? "All surahs" : "Whole surah", surahs, mode: "arabic", voice: "en",
            order: surahs.map((_, i) => i), pos: 0, segments: [], seg: 0,
        };
        void loadTrack(surahs.indexOf(surah));
    }, [loadTrack]);

    const resume = useCallback((place: ListenPlace) => {
        const list = place.playlistId ? playlistsRef.current.find((p) => p.id === place.playlistId) : undefined;
        const index = list?.surahs.indexOf(place.surah) ?? -1;
        if (list && index >= 0) playPlaylist(list, index);
        else playSurah(place.surah, { goOn: true });
        // Set after the calls above, which clear it. The file is still loading.
        const exact = (!list || list.mode === "arabic") && place.reciter === settingsRef.current.reciter;
        startAt.current = exact ? { seconds: place.at } : { ayah: place.ayah };
    }, [playPlaylist, playSurah]);

    const seek = useCallback((seconds: number) => {
        const el = audioRef.current;
        if (!el || !Number.isFinite(el.duration)) return;
        sleepStop.current = null;
        el.currentTime = Math.min(Math.max(0, seconds), Math.max(0, el.duration - 0.2));
    }, []);

    const setRange = useCallback((next: VerseRange | null) => {
        setRangeOnly(next);
        const s = session.current;
        const el = audioRef.current;
        const bounds = next && s ? rangeBounds(s.segments[s.seg]?.timings ?? [], next) : null;
        if (!bounds || !el) return;
        const now = el.currentTime * 1000;
        if (now < bounds.start || now >= bounds.end) seek(bounds.start / 1000);
    }, [seek, setRangeOnly]);

    const setSpeed = useCallback((speed: number) => {
        setSettings((s) => ({ ...s, speed }));
        settingsRef.current = { ...settingsRef.current, speed };
        const el = audioRef.current;
        if (!el) return;
        el.defaultPlaybackRate = speed;
        el.playbackRate = speed;
    }, []);

    const playVerses = useCallback((verses: ReaderVerse[], startIndex: number) => {
        const start = verses[startIndex];
        if (!start) return;
        const playable = verses.filter((v) => v.url);
        const index = playable.indexOf(start);
        if (index < 0) return;
        loadToken.current++;
        loading.current = false;
        startAt.current = null;
        setRangeOnly(null);
        session.current = {
            source: "verses", reciter: settingsRef.current.reciter, playlistId: "", playlistName: "Quran reader", surahs: [start.surah], mode: "arabic", voice: "en",
            order: [0], pos: 0, seg: index,
            segments: playable.map((v) => ({ url: v.url, kind: "arabic" as const, ayah: v.ayah, surah: v.surah })),
        };
        playSegment(index);
    }, [playSegment, setRangeOnly]);

    const pause = useCallback(() => {
        wantPlay.current = false;
        audioRef.current?.pause();
        if (loading.current) {
            setStatus("paused");
            setNowPlayingState("paused");
        }
    }, []);

    const toggle = useCallback(() => {
        const el = audioRef.current;
        const s = session.current;
        if (!el || !s) return;
        if (loading.current) {
            wantPlay.current = !wantPlay.current;
            setStatus(wantPlay.current ? "loading" : "paused");
            return;
        }
        if (!s.segments.length) {
            void loadTrack(s.pos);
            return;
        }
        if (el.paused) {
            // After an error the element stays broken until its file is set again.
            if (!el.src || el.ended || el.error || !isCurrentSource()) {
                if (el.error && el.currentTime > 1) startAt.current = { seconds: el.currentTime };
                playSegment(s.seg);
                return;
            }
            claimAudioFocus("playlist");
            wantPlay.current = true;
            const gen = playGen.current;
            el.play().catch((e) => {
                if (gen === playGen.current && e?.name !== "AbortError") setStatus("paused");
            });
        } else {
            wantPlay.current = false;
            el.pause();
        }
    }, [isCurrentSource, loadTrack, playSegment]);

    const next = useCallback(() => {
        const s = session.current;
        if (!s) return;
        startAt.current = null;
        if (s.source === "verses") {
            if (s.seg + 1 < s.segments.length) playSegment(s.seg + 1);
            return;
        }
        void loadTrack(skipForward(s.pos, s.order.length));
    }, [loadTrack, playSegment]);

    const previous = useCallback(() => {
        const s = session.current;
        const el = audioRef.current;
        if (!s) return;
        startAt.current = null;
        if (s.source === "verses") {
            playSegment((el?.currentTime ?? 0) > 3 ? s.seg : Math.max(0, s.seg - 1));
            return;
        }
        // Like a music app: the first press goes back to the start of this surah.
        const started = s.mode === "arabic" ? (el?.currentTime ?? 0) > 3 : s.seg > 1;
        if (started) playSegment(0);
        else void loadTrack(skipBack(s.pos, s.order.length));
    }, [loadTrack, playSegment]);

    const rememberRef = useRef<() => void>(() => undefined);
    const stop = useCallback(() => {
        rememberRef.current();
        loadToken.current++;
        loading.current = false;
        playGen.current++;
        wantPlay.current = false;
        session.current = null;
        startAt.current = null;
        setRangeOnly(null);
        setSleep(null);
        const el = audioRef.current;
        if (el) {
            el.pause();
            el.removeAttribute("src");
            el.load();
        }
        setStatus("idle");
        setNowPlaying(null);
        setNowPlayingMetadata(null);
        setNowPlayingState("none");
    }, [setRangeOnly, setSleep]);

    const stopRef = useRef(stop);
    stopRef.current = stop;

    const pauseRef = useRef(pause);
    pauseRef.current = pause;

    const cycleRepeat = useCallback(() => {
        setSettings((s) => ({ ...s, repeat: s.repeat === "off" ? "all" : s.repeat === "all" ? "one" : "off" }));
    }, []);

    const toggleShuffle = useCallback(() => {
        const shuffle = !settingsRef.current.shuffle;
        const s = session.current;
        if (s) {
            // Keep the current surah playing and reorder what comes after it.
            const current = s.order[s.pos];
            s.order = buildOrder(s.surahs.length, shuffle, current);
            s.pos = shuffle ? 0 : current;
            publish();
        }
        setSettings((prev) => ({ ...prev, shuffle }));
    }, [publish]);

    const setReciter = useCallback((reciter: string) => {
        if (reciter === settingsRef.current.reciter) return;
        settingsRef.current = { ...settingsRef.current, reciter };
        setSettings((s) => ({ ...s, reciter }));
        // A whole surah starts again with the new voice; paused audio is dropped.
        if (session.current?.source === "surah" || (isAppShell && session.current?.source === "playlist")) {
            const playing = session.current;
            playing.reciter = reciter;
            // The new voice picks up at the same verse.
            const at = timingAt(playing.segments[playing.seg]?.timings ?? [], (audioRef.current?.currentTime ?? 0) * 1000);
            const ayah = playing.segments[playing.seg]?.ayah ?? at?.ayah ?? 1;
            startAt.current = ayah > 1 ? { ayah } : null;
            const wanted = wantPlay.current;
            if (wanted || isAppShell) void loadTrack(playing.pos);
            else stopRef.current();
            if (!wanted && isAppShell) {
                wantPlay.current = false;
                setStatus("paused");
                setNowPlayingState("paused");
            }
        } else if (session.current?.source === "verses") stopRef.current();
    }, [loadTrack]);

    // Stop when the reader signs out: playlists belong to the account.
    const lastUser = useRef(userId);
    useEffect(() => {
        const before = lastUser.current;
        lastUser.current = userId;
        if (before && !userId && session.current?.source === "playlist") stop();
    }, [userId, stop]);

    // Other audio on the page (a verse, the whole-surah button) pauses the playlist.
    useEffect(() => onAudioFocusLost("playlist", () => {
        pauseRef.current();
    }), []);

    // The Android WebView pauses audio a few seconds after the app leaves the
    // screen, and retrying there only stutters. Pick up again when the reader comes back.
    const resumeIfWanted = useCallback(() => {
        const el = audioRef.current;
        // Skip while a new surah is loading: the element still holds the old file.
        if (!isAndroidApp() || !el || !wantPlay.current || !el.paused || !isCurrentSource()) return;
        if (el.ended) handleEnded();
        else el.play().catch(() => undefined);
    }, [handleEnded, isCurrentSource]);
    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === "visible") resumeIfWanted();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
    }, [resumeIfWanted]);

    // Audio element events
    useEffect(() => {
        const el = audioRef.current;
        if (!el) return;
        const onPlay = () => {
            setStatus("playing");
            setNowPlayingState("playing");
        };
        const onPause = () => {
            if (el.ended) return;
            // Paused by the system while in the background (the Android WebView does
            // this): keep showing "playing" so it resumes when the reader comes back.
            if (isAndroidApp() && document.visibilityState === "hidden" && wantPlay.current && !loading.current) return;
            setStatus((st) => (st === "loading" ? st : "paused"));
            setNowPlayingState("paused");
        };
        const onError = () => {
            const s = session.current;
            if (!s || !isCurrentSource()) return;
            // A saved file that will not open: play the online copy from the same place.
            if (s.segments[s.seg].saved) {
                brokenFiles.add(`${s.reciter}-${s.surahs[s.order[s.pos]]}`);
                if (el.currentTime > 1) startAt.current = { seconds: el.currentTime };
                void loadTrack(s.pos);
                return;
            }
            if (navigator.onLine === false) {
                wantPlay.current = false;
                setStatus("paused");
                setNowPlayingState("paused");
                toast.error("You are offline. Connect to the internet, or play a surah you have downloaded.");
                return;
            }
            // A missing verse file should not stop the whole playlist.
            if (s.segments.length > 1) handleEnded();
            else {
                setStatus("paused");
                setNowPlayingState("paused");
                toast.error("This recitation could not be played. Check your connection, or try another reciter.");
            }
        };
        el.addEventListener("play", onPlay);
        el.addEventListener("pause", onPause);
        el.addEventListener("ended", handleEnded);
        el.addEventListener("error", onError);
        return () => {
            el.removeEventListener("play", onPlay);
            el.removeEventListener("pause", onPause);
            el.removeEventListener("ended", handleEnded);
            el.removeEventListener("error", onError);
        };
    }, [audio, handleEnded, isCurrentSource, loadTrack]);

    // Start part-way, repeat verses, stop for sleep, and remember the place.
    useEffect(() => {
        const el = audioRef.current;
        if (!el) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let savedAt = 0;
        const remember = () => {
            const s = session.current;
            const segment = s?.segments[s.seg];
            if (!isAppShell || !s || !segment || s.source === "verses" || !isCurrentSource() || startAt.current) return;
            savedAt = Date.now();
            const seconds = el.ended ? 0 : el.currentTime;
            saveListenPlace({
                surah: s.surahs[s.order[s.pos]],
                ayah: segment.ayah ?? timingAt(segment.timings ?? [], seconds * 1000)?.ayah ?? 1,
                at: s.mode === "arabic" ? seconds : 0,
                duration: s.mode === "arabic" && Number.isFinite(el.duration) ? el.duration : 0,
                reciter: s.reciter,
                ...(s.source === "playlist" ? { playlistId: s.playlistId, playlistName: s.playlistName } : {}),
            });
        };
        rememberRef.current = remember;
        const onLoaded = () => {
            const s = session.current;
            const want = startAt.current;
            if (!want || !s || !isCurrentSource()) return;
            startAt.current = null;
            const seconds = want.ayah ? (s.segments[s.seg].timings?.find((t) => t.ayah === want.ayah)?.from ?? 0) / 1000 : (want.seconds ?? 0);
            if (seconds > 0 && seconds < el.duration - 1) el.currentTime = seconds;
        };
        const check = () => {
            clearTimeout(timer);
            const s = session.current;
            const timings = s?.segments[s.seg]?.timings ?? [];
            if (!s || el.paused || !isCurrentSource()) return;
            const now = el.currentTime * 1000;
            const due: number[] = [];

            // "After this surah" lets a repeated range play on to the end.
            const bounds = rangeRef.current && sleepRef.current !== "surah" ? rangeBounds(timings, rangeRef.current) : null;
            if (bounds) {
                if (now >= bounds.end - 30) el.currentTime = bounds.start / 1000;
                else due.push(bounds.end - 30);
            }
            const sleeping = sleepRef.current;
            if (sleeping && sleeping !== "surah" && Date.now() >= sleeping.at) {
                // Always finish the verse.
                if (sleepStop.current === null) {
                    const end = timingAt(timings, now)?.to ?? now;
                    sleepStop.current = timings.length ? end : s.segments.length > 1 ? Infinity : now;
                }
                if (now >= sleepStop.current - 30) {
                    setSleep(null);
                    wantPlay.current = false;
                    el.pause();
                } else if (Number.isFinite(sleepStop.current)) due.push(sleepStop.current - 30);
            }
            // timeupdate comes about four times a second, too coarse to stop exactly between two verses.
            const wait = Math.min(...due) - now;
            if (wait < 400) timer = setTimeout(check, Math.max(10, wait / el.playbackRate));
            if (Date.now() - savedAt > 5000) remember();
        };
        el.addEventListener("loadedmetadata", onLoaded);
        el.addEventListener("timeupdate", check);
        el.addEventListener("pause", remember);
        el.addEventListener("seeked", remember);
        return () => {
            clearTimeout(timer);
            el.removeEventListener("loadedmetadata", onLoaded);
            el.removeEventListener("timeupdate", check);
            el.removeEventListener("pause", remember);
            el.removeEventListener("seeked", remember);
        };
    }, [audio, isCurrentSource, setSleep]);

    // Lock screen and notification controls
    useEffect(() => {
        const handlers: [NowPlayingAction, NowPlayingHandler][] = [
            ["play", () => {
                if (audioRef.current?.paused) toggle();
            }],
            ["pause", () => pause()],
            ["nexttrack", () => next()],
            ["previoustrack", () => previous()],
            ["stop", () => stop()],
            ["seekto", (d) => {
                const el = audioRef.current;
                if (el && d.seekTime != null && Number.isFinite(el.duration)) el.currentTime = Math.min(Math.max(0, d.seekTime), el.duration);
            }],
        ];
        for (const [action, handler] of handlers) setNowPlayingHandler(action, handler);
        return () => {
            for (const [action] of handlers) setNowPlayingHandler(action, null);
        };
    }, [toggle, pause, next, previous, stop]);

    useEffect(() => {
        if (!nowPlaying) return;
        const { source, surah, ayah, kind, playlistName } = nowPlaying;
        const voice = TRANSLATION_VOICES.find((v) => v.id === nowPlaying.voice);
        const artist = kind === "translation" ? (voice ? `${voice.label} translation, ${voice.credit}` : "Translation") : reciterName(nowPlaying.reciter);
        setNowPlayingMetadata({
            title: ayah ? `Surah ${surah.englishName}, Ayah ${ayah} of ${surah.ayahs}` : `Surah ${surah.englishName}`,
            artist,
            album: source === "playlist" ? playlistName : "Mastering Quran",
            surah: { number: surah.number, arabicName: surah.arabicName, englishName: surah.englishName },
        });
    }, [nowPlaying]);

    // Seek bar on the lock screen, for whole-surah audio.
    useEffect(() => {
        const el = audioRef.current;
        if (!el) return;
        const update = () => {
            if (!session.current || !Number.isFinite(el.duration) || el.duration <= 0) return;
            setNowPlayingPosition(el.duration, Math.min(el.currentTime, el.duration), el.playbackRate);
        };
        el.addEventListener("loadedmetadata", update);
        el.addEventListener("seeked", update);
        el.addEventListener("play", update);
        // Without this a paused card jumps back to the last position it was told about.
        el.addEventListener("pause", update);
        el.addEventListener("ratechange", update);
        return () => {
            el.removeEventListener("ratechange", update);
            el.removeEventListener("loadedmetadata", update);
            el.removeEventListener("seeked", update);
            el.removeEventListener("play", update);
            el.removeEventListener("pause", update);
        };
    }, [audio]);

    const attachAudio = useCallback((el: HTMLAudioElement | null) => {
        audioRef.current = el;
        setAudio(el);
    }, []);

    const value = useMemo<PlayerContextValue>(() => ({
        playlists,
        playlistsReady,
        setPlaylists,
        reciter: settings.reciter,
        setReciter,
        repeat: settings.repeat,
        cycleRepeat,
        shuffle: settings.shuffle,
        toggleShuffle,
        status,
        nowPlaying,
        audio,
        playPlaylist,
        playSurah,
        resume,
        speed: settings.speed,
        setSpeed,
        sleep,
        setSleep,
        range,
        setRange,
        seek,
        playVerses,
        continuous,
        setContinuous,
        readerBar,
        setReaderBar,
        toggle,
        pause,
        next,
        previous,
        stop,
    }), [playlists, playlistsReady, setPlaylists, settings, setReciter, cycleRepeat, toggleShuffle, status, nowPlaying, audio, playPlaylist, playSurah, resume, setSpeed, sleep, setSleep, range, setRange, seek, playVerses, continuous, setContinuous, readerBar, toggle, pause, next, previous, stop]);

    return (
        <PlayerContext.Provider value={value}>
            {children}
            <audio ref={attachAudio} preload="auto" className="hidden" />
        </PlayerContext.Provider>
    );
}

export function usePlayer() {
    const ctx = useContext(PlayerContext);
    if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
    return ctx;
}
