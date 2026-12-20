import { copyText, shareText } from "@/lib/share-file";
import { fetchAllVerses } from "@/lib/fetch-verses";
import { getSurah } from "@/lib/surah-list";
import { TRANSLATIONS, TAFSIRS } from "@/lib/study-editions";
import { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSearchParams, useParams, useNavigate, Link } from "react-router-dom";
import { Search, Play, Pause, BookOpen, Loader2, AlertCircle, Bookmark, BookmarkCheck, Volume2, VolumeX, SkipForward, SkipBack, ChevronLeft, ChevronRight, LocateFixed, Star, X, Mic, Languages, Layers, Copy, Share2, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import SEO from "@/components/SEO";
import TafsirPanel from "@/components/TafsirPanel";
import WordByWordVerse, { QuranWord } from "@/components/WordByWordVerse";
import TajweedText, { TajweedLegend } from "@/components/TajweedText";
import ChapterInfoPanel from "@/components/ChapterInfoPanel";
import SimilarVersesPanel from "@/components/SimilarVersesPanel";
import CompareTranslationsModal from "@/components/CompareTranslationsModal";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { RECITERS, verseAudioId, chapterAudioId } from "@/lib/reciters";
import { ReciterPicker } from "@/components/ReciterPicker";
import { usePlayer } from "@/contexts/PlayerContext";
import { useFollowRecitation } from "@/hooks/useFollowRecitation";
import AddToPlaylist from "@/components/AddToPlaylist";

const VerseActionsModal = lazy(() => import("@/components/VerseActionsModal"));

// Types
interface Surah {
    number: number;
    name: string;
    englishName: string;
    englishNameTranslation: string;
    numberOfAyahs: number;
    revelationType: string;
}

interface Ayah {
    number: number;
    text: string;
    numberInSurah: number;
    audio?: string;
    sajda?: boolean | { id: number; recommended: boolean; obligatory: boolean };
}

interface VerseData {
    number: number;
    surahNumber: number;
    globalNumber: number;
    arabic: string;
    arabicTajweed?: string;
    english: string;
    urdu: string;
    audio?: string;
    isSajda: boolean;
    tafsir?: string;
    words?: QuranWord[];
}

interface SearchResult {
    number: number;
    text: string;
    surah: { number: number; name: string; englishName: string };
    numberInSurah: number;
}

interface Bookmark {
    surahNumber: number;
    verseNumber: number;
    surahName: string;
    timestamp: number;
}

function readLocalBookmarks(): Bookmark[] {
    try {
        const saved = JSON.parse(localStorage.getItem("quranBookmarks") ?? "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

function writeLocalBookmarks(list: Bookmark[]) {
    if (list.length) localStorage.setItem("quranBookmarks", JSON.stringify(list));
    else localStorage.removeItem("quranBookmarks");
}

/** Right-to-left script and font for Urdu; everything else reads left to right. */
function translationStyle(id: string) {
    const urdu = TRANSLATIONS.find((t) => t.id === id)?.language === "Urdu";
    return { dir: urdu ? ("rtl" as const) : ("ltr" as const), className: urdu ? "text-right font-noto-nastaliq text-lg leading-[2.2]" : "leading-relaxed text-[15px]", rtl: urdu };
}

// Strip HTML footnote markers from Quran.com translation text
// Same rule as scripts/prerender/generate.mjs: drop the brand when the title would pass 70 characters.
const quranTitle = (title: string) => (title.length + " | Mastering Quran".length <= 70 ? `${title} | Mastering Quran` : title);

const cleanTranslation = (text: string | undefined | null): string =>
    (text || "").replace(/<sup[^>]*>.*?<\/sup>/g, "").replace(/<[^>]+>/g, "").trim();

// Turn Quran.com's relative audio URL into an absolute HTTPS URL
const normalizeAudioUrl = (url: string | undefined | null): string | undefined => {
    if (!url) return undefined;
    if (url.startsWith("http")) return url;
    if (url.startsWith("//")) return "https:" + url;
    return "https://verses.quran.com/" + url;
};

export default function Quran() {
    const [searchParams] = useSearchParams();
    const params = useParams<{ surah?: string; ayah?: string }>();
    const navigate = useNavigate();

    // Target verse comes from the path (/quran/2 or /quran/2/255, the prerendered pages)
    // or from the legacy ?verse=SURAH:AYAH query param (e.g. from Prophets / Seerah / Share).
    const targetFromPath = (() => {
        if (!params.surah || !/^\d{1,3}$/.test(params.surah)) return null;
        const ayah = params.ayah && /^\d{1,3}$/.test(params.ayah) ? parseInt(params.ayah, 10) : null;
        return { surah: parseInt(params.surah, 10), ayah };
    })();
    const verseParam = searchParams.get("verse");
    const targetFromQuery = (() => {
        if (!verseParam) return null;
        const m = /^(\d{1,3}):(\d{1,3})$/.exec(verseParam.trim());
        if (!m) return null;
        return { surah: parseInt(m[1], 10), ayah: parseInt(m[2], 10) as number | null };
    })();
    const target = targetFromPath ?? targetFromQuery;

    // State
    const [surahs, setSurahs] = useState<Surah[]>([]);
    const [currentSurah, setCurrentSurah] = useState<Surah | null>(null);
    const [verses, setVerses] = useState<VerseData[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [highlightVerse, setHighlightVerse] = useState<number | null>(target?.ayah ?? null);

    // Search state
    const [searchQuery, setSearchQuery] = useState("");
    const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [showSearchResults, setShowSearchResults] = useState(false);

    // Audio state
    // Shared with playlists, so one choice of reciter applies everywhere and is remembered.
    // Audio lives in the shared player, so it keeps going when the phone locks or the page changes.
    const player = usePlayer();
    const { reciter: selectedReciter, setReciter: setSelectedReciter, nowPlaying, status: playerStatus, continuous: isContinuousPlay, setContinuous: setIsContinuousPlay, setReaderBar } = player;

    // Translation state
    // Saheeh International by default (matches the prerendered pages and the Shorts); the reader's choice is remembered.
    const [selectedTranslation, setSelectedTranslationState] = useState(() => {
        try {
            return localStorage.getItem("mq-translation") || "20";
        } catch {
            return "20";
        }
    });
    const setSelectedTranslation = (id: string) => {
        setSelectedTranslationState(id);
        try {
            localStorage.setItem("mq-translation", id);
        } catch {
            /* storage blocked */
        }
    };
    const [secondaryTranslation, setSecondaryTranslation] = useState("57");

    // Navigation state
    const [viewMode, setViewMode] = useState<"surah" | "juz" | "hizb" | "rub" | "manzil" | "page">("surah");
    const [currentJuz, setCurrentJuz] = useState(1);
    const [currentHizb, setCurrentHizb] = useState(1);
    const [currentRub, setCurrentRub] = useState(1);
    const [currentManzil, setCurrentManzil] = useState(1);
    const [currentPage, setCurrentPage] = useState(1);

    // Full-surah audio
    const fullSurahActive = nowPlaying?.source === "surah" && nowPlaying.surah.number === currentSurah?.number;
    const fullSurahPlaying = fullSurahActive && playerStatus === "playing";
    const fullSurahLoading = fullSurahActive && playerStatus === "loading";

    // Bookmarks state
    const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
    const [showBookmarks, setShowBookmarks] = useState(false);
    const [copiedVerseId, setCopiedVerseId] = useState<number | null>(null);

    // Tafsir state
    const [showTafsir, setShowTafsir] = useState(false);
    const [selectedTafsir, setSelectedTafsir] = useState("en-tafisr-ibn-kathir");

    // Word-by-word mode
    const [showWordByWord, setShowWordByWord] = useState(false);

    // Tajweed mode (color-coded tajweed rules)
    const [showTajweed, setShowTajweed] = useState(false);
    const [beginnerMode, setBeginnerMode] = useState(false);

    // Per-verse "show similar" toggle
    const [expandedSimilar, setExpandedSimilar] = useState<Set<string>>(new Set());

    // Compare-translations modal — stores the verse_key currently being compared
    const [compareKey, setCompareKey] = useState<string | null>(null);

    // Notes + memorization modal
    const [actionsVerse, setActionsVerse] = useState<{ surah: number; ayah: number } | null>(null);

    // Auth-aware bookmark sync
    const { user } = useAuth();
    // Signed in, bookmarks live in the account; signed out, on this device. Signing in moves them over.
    useEffect(() => {
        if (!user) {
            setBookmarks(readLocalBookmarks());
            return;
        }
        let active = true;
        void (async () => {
            const { addBookmark, listBookmarks } = await import("@/lib/queries/bookmarks");
            const local = readLocalBookmarks();
            const kept: Bookmark[] = [];
            for (const b of local) {
                try {
                    await addBookmark(user.id, b.surahNumber, b.verseNumber, b.surahName);
                } catch {
                    kept.push(b); // Try again next time.
                }
            }
            // Uploaded ones leave this device even if the reader signed out meanwhile.
            if (local.length) {
                writeLocalBookmarks(kept);
                if (active && kept.length < local.length) toast.success("Your bookmarks are saved to your account");
            }
            try {
                const rows = await listBookmarks(user.id);
                if (!active) return;
                setBookmarks([
                    ...rows.map((r) => ({ surahNumber: r.surah, verseNumber: r.ayah, surahName: getSurah(r.surah)?.englishName ?? "", timestamp: Date.parse(r.created_at) })),
                    ...kept,
                ]);
            } catch {
                if (!active) return;
                setBookmarks(kept);
                toast.error("Your bookmarks could not be loaded");
            }
        })();
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);
    const toggleSimilar = (verseKey: string) => {
        setExpandedSimilar((prev) => {
            const next = new Set(prev);
            if (next.has(verseKey)) next.delete(verseKey); else next.add(verseKey);
            return next;
        });
    };


    const saveBookmark = async (surahNumber: number, verseNumber: number, surahName: string) => {
        const before = bookmarks;
        const same = (b: Bookmark) => b.surahNumber === surahNumber && b.verseNumber === verseNumber;
        const exists = before.some(same);
        const next = exists ? before.filter((b) => !same(b)) : [...before, { surahNumber, verseNumber, surahName, timestamp: Date.now() }];
        setBookmarks(next);
        try {
            if (user) {
                const { addBookmark, removeBookmark } = await import("@/lib/queries/bookmarks");
                if (exists) await removeBookmark(user.id, `${surahNumber}:${verseNumber}`);
                else await addBookmark(user.id, surahNumber, verseNumber, surahName);
                // One kept on this device after a failed sync must not come back.
                if (exists) writeLocalBookmarks(readLocalBookmarks().filter((b) => !same(b)));
            } else {
                writeLocalBookmarks(next);
            }
            toast.success(exists ? "Bookmark removed" : "Bookmark added");
        } catch {
            // Undo only this verse: others may have changed meanwhile.
            setBookmarks((now) => (exists ? [...now.filter((b) => !same(b)), ...before.filter(same)] : now.filter((b) => !same(b))));
            toast.error("Your bookmark could not be saved. Please try again.");
        }
    };

    const isBookmarked = (surahNumber: number, verseNumber: number) => {
        return bookmarks.some(
            b => b.surahNumber === surahNumber && b.verseNumber === verseNumber
        );
    };

    // Fetch Surah List (Quran.com API v4)
    useEffect(() => {
        const fetchSurahs = async () => {
            try {
                const response = await fetch("https://api.quran.com/api/v4/chapters?language=en");
                const data = await response.json();
                const mapped: Surah[] = (data.chapters || []).map((c: any) => ({
                    number: c.id,
                    name: c.name_arabic,
                    englishName: c.name_simple,
                    englishNameTranslation: c.translated_name?.name || "",
                    numberOfAyahs: c.verses_count,
                    revelationType: c.revelation_place === "makkah" ? "Meccan" : "Medinan",
                }));
                if (mapped.length) {
                    setSurahs(mapped);
                    // Priority: ?verse=S:A query param > lastViewedSurah > Fatiha
                    let initialSurahNumber: number;
                    if (target?.surah) {
                        initialSurahNumber = target.surah;
                    } else {
                        const lastViewed = localStorage.getItem("lastViewedSurah");
                        initialSurahNumber = lastViewed ? parseInt(lastViewed) : 1;
                    }
                    const initialSurah = mapped.find((s: Surah) => s.number === initialSurahNumber);
                    setCurrentSurah(initialSurah || mapped[0]);
                } else {
                    setError("Failed to fetch Surahs");
                }
            } catch (err) {
                setError("We could not load this. Check your internet connection and try again.");
            } finally {
                setLoading(false);
            }
        };

        fetchSurahs();
    }, []);

    // Only the newest request may change the page: a slow earlier one could bring back the old reciter.
    const verseRequest = useRef(0);

    // Fetch Verses based on view mode
    useEffect(() => {
        if (viewMode === "surah" && currentSurah) {
            fetchSurahVerses();
        } else if (viewMode === "juz") {
            fetchJuzVerses();
        } else if (viewMode === "hizb") {
            fetchHizbVerses();
        } else if (viewMode === "rub") {
            fetchRubVerses();
        } else if (viewMode === "manzil") {
            fetchManzilVerses();
        } else if (viewMode === "page") {
            fetchPageVerses();
        }
    }, [currentSurah, viewMode, currentJuz, currentHizb, currentRub, currentManzil, currentPage, selectedReciter, selectedTranslation, secondaryTranslation]);

    // Scroll to and highlight the ayah when the URL carries ?verse=S:A and the verses have loaded.
    useEffect(() => {
        if (!highlightVerse || !verses.length || !currentSurah) return;
        if (currentSurah.number !== target?.surah) return;
        // Defer until the DOM renders the card
        const id = `ayah-${currentSurah.number}-${highlightVerse}`;
        const t = setTimeout(() => {
            const el = document.getElementById(id);
            if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        }, 200);
        // Remove the highlight ring after a few seconds so it doesn't stay forever
        const t2 = setTimeout(() => setHighlightVerse(null), 6000);
        return () => {
            clearTimeout(t);
            clearTimeout(t2);
        };
    }, [verses, highlightVerse, currentSurah, target?.surah]);

    // Follow the URL when it changes while the reader stays mounted (internal links,
    // back/forward, search results and bookmarks all navigate to /quran/S/A).
    useEffect(() => {
        if (!target || !surahs.length) return;
        if (currentSurah?.number !== target.surah) {
            const s = surahs.find((x) => x.number === target.surah);
            if (s) {
                setCurrentSurah(s);
                setViewMode("surah");
            }
        }
        if (target.ayah) setHighlightVerse(target.ayah);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target?.surah, target?.ayah, surahs.length]);

    // Keep the URL on the surah being read so it can be shared and matches the
    // prerendered page. Legacy ?verse=S:A links are rewritten to /quran/S/A.
    useEffect(() => {
        if (viewMode !== "surah" || !currentSurah) return;
        if (!targetFromPath && targetFromQuery && targetFromQuery.surah === currentSurah.number) {
            navigate(`/quran/${targetFromQuery.surah}/${targetFromQuery.ayah}`, { replace: true });
            return;
        }
        if (targetFromPath?.surah === currentSurah.number) return;
        navigate(`/quran/${currentSurah.number}`, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentSurah, viewMode]);

    // Map Quran.com verses payload to our VerseData shape
    const mapQuranComVerses = (verses: any[]): VerseData[] =>
        (verses || []).map((v: any) => {
            const [surahNum, ayahNum] = String(v.verse_key || "1:1").split(":").map(Number);
            const primary = v.translations?.find((t: any) => String(t.resource_id) === selectedTranslation);
            const secondary = v.translations?.find((t: any) => String(t.resource_id) === secondaryTranslation);
            return {
                number: ayahNum,
                surahNumber: surahNum,
                globalNumber: v.id,
                arabic: v.text_uthmani || "",
                arabicTajweed: v.text_uthmani_tajweed || undefined,
                english: cleanTranslation(primary?.text),
                urdu: cleanTranslation(secondary?.text),
                audio: normalizeAudioUrl(v.audio?.url),
                isSajda: !!v.sajdah_type,
                words: Array.isArray(v.words) ? v.words as QuranWord[] : undefined,
            } as VerseData;
        });

    const fetchSurahVerses = async () => {
        if (!currentSurah) return;

        const request = ++verseRequest.current;
        const stale = () => request !== verseRequest.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await fetchAllVerses(`https://api.quran.com/api/v4/verses/by_chapter/${currentSurah.number}?translations=${selectedTranslation},${secondaryTranslation}&audio=${verseAudioId(selectedReciter)}&fields=text_uthmani,text_uthmani_tajweed,sajdah_type&words=true&word_fields=text_uthmani,translation,transliteration,audio_url,char_type_name`);
            if (stale()) return;

            if (loaded.length) {
                setVerses(mapQuranComVerses(loaded));
                localStorage.setItem("lastViewedSurah", currentSurah.number.toString());
                // Fire-and-forget: record today's reading activity for streak tracking
                if (user) {
                    const firstVerse = loaded[0];
                    const vkey = firstVerse?.verse_key || `${currentSurah.number}:1`;
                    void import("@/lib/queries/streak")
                        .then(({ recordReading }) => recordReading(user.id, vkey))
                        .catch(() => { });
                }
            } else {
                setError("Failed to fetch verses");
            }
        } catch (err) {
            if (stale()) return;
            setError("We could not load this. Check your internet connection and try again.");
        } finally {
            if (!stale()) setLoading(false);
        }
    };

    const fetchJuzVerses = async () => {
        const request = ++verseRequest.current;
        const stale = () => request !== verseRequest.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await fetchAllVerses(`https://api.quran.com/api/v4/verses/by_juz/${currentJuz}?translations=${selectedTranslation},${secondaryTranslation}&audio=${verseAudioId(selectedReciter)}&fields=text_uthmani,text_uthmani_tajweed,sajdah_type&words=true&word_fields=text_uthmani,translation,transliteration,audio_url,char_type_name`);
            if (stale()) return;

            if (loaded.length) {
                setVerses(mapQuranComVerses(loaded));
            } else {
                setError("Failed to fetch Juz");
            }
        } catch (err) {
            if (stale()) return;
            setError("We could not load this. Check your internet connection and try again.");
        } finally {
            if (!stale()) setLoading(false);
        }
    };

    const fetchPageVerses = async () => {
        const request = ++verseRequest.current;
        const stale = () => request !== verseRequest.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await fetchAllVerses(`https://api.quran.com/api/v4/verses/by_page/${currentPage}?translations=${selectedTranslation},${secondaryTranslation}&audio=${verseAudioId(selectedReciter)}&fields=text_uthmani,text_uthmani_tajweed,sajdah_type&words=true&word_fields=text_uthmani,translation,transliteration,audio_url,char_type_name`);
            if (stale()) return;

            if (loaded.length) {
                setVerses(mapQuranComVerses(loaded));
            } else {
                setError("Failed to fetch page");
            }
        } catch (err) {
            if (stale()) return;
            setError("We could not load this. Check your internet connection and try again.");
        } finally {
            if (!stale()) setLoading(false);
        }
    };

    const fetchHizbVerses = async () => {
        const request = ++verseRequest.current;
        const stale = () => request !== verseRequest.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await fetchAllVerses(`https://api.quran.com/api/v4/verses/by_hizb/${currentHizb}?translations=${selectedTranslation},${secondaryTranslation}&audio=${verseAudioId(selectedReciter)}&fields=text_uthmani,text_uthmani_tajweed,sajdah_type&words=true&word_fields=text_uthmani,translation,transliteration,audio_url,char_type_name`);
            if (stale()) return;

            if (loaded.length) {
                setVerses(mapQuranComVerses(loaded));
            } else {
                setError("Failed to fetch Hizb");
            }
        } catch (err) {
            if (stale()) return;
            setError("We could not load this. Check your internet connection and try again.");
        } finally {
            if (!stale()) setLoading(false);
        }
    };

    const fetchRubVerses = async () => {
        const request = ++verseRequest.current;
        const stale = () => request !== verseRequest.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await fetchAllVerses(`https://api.quran.com/api/v4/verses/by_rub/${currentRub}?translations=${selectedTranslation},${secondaryTranslation}&audio=${verseAudioId(selectedReciter)}&fields=text_uthmani,text_uthmani_tajweed,sajdah_type&words=true&word_fields=text_uthmani,translation,transliteration,audio_url,char_type_name`);
            if (stale()) return;
            if (loaded.length) setVerses(mapQuranComVerses(loaded));
            else setError("Failed to fetch Rub");
        } catch (err) {
            if (stale()) return;
            setError("We could not load this. Check your internet connection and try again.");
        } finally {
            if (!stale()) setLoading(false);
        }
    };

    const fetchManzilVerses = async () => {
        const request = ++verseRequest.current;
        const stale = () => request !== verseRequest.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await fetchAllVerses(`https://api.quran.com/api/v4/verses/by_manzil/${currentManzil}?translations=${selectedTranslation},${secondaryTranslation}&audio=${verseAudioId(selectedReciter)}&fields=text_uthmani,text_uthmani_tajweed,sajdah_type&words=true&word_fields=text_uthmani,translation,transliteration,audio_url,char_type_name`);
            if (stale()) return;
            if (loaded.length) setVerses(mapQuranComVerses(loaded));
            else setError("Failed to fetch Manzil");
        } catch (err) {
            if (stale()) return;
            setError("We could not load this. Check your internet connection and try again.");
        } finally {
            if (!stale()) setLoading(false);
        }
    };

    const toggleFullSurahAudio = () => {
        if (!currentSurah) return;
        if (fullSurahActive) player.toggle();
        else player.playSurah(currentSurah.number);
    };

    // The playlist mini player sits on top of this page's verse bar instead of under it.
    const verseBarRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const bar = verseBarRef.current;
        if (!bar) return;
        const root = document.documentElement;
        const update = () => {
            root.style.setProperty("--mq-page-bar", `${bar.offsetHeight}px`);
            root.style.setProperty("--mq-mini-pad", "0px");
        };
        const observer = new ResizeObserver(update);
        observer.observe(bar);
        update();
        return () => {
            observer.disconnect();
            root.style.removeProperty("--mq-page-bar");
            root.style.removeProperty("--mq-mini-pad");
        };
    }, []);

    // Search functionality
    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!searchQuery.trim()) return;

        setIsSearching(true);
        setShowSearchResults(true);
        try {
            const response = await fetch(
                `https://api.quran.com/api/v4/search?q=${encodeURIComponent(searchQuery)}&size=50&language=en`
            );
            const data = await response.json();

            const results: SearchResult[] = (data.search?.results || []).slice(0, 50).map((m: any) => {
                const [surahNum, ayahNum] = String(m.verse_key || "1:1").split(":").map(Number);
                const surah = surahs.find((s) => s.number === surahNum);
                const firstTranslation = m.translations?.[0]?.text || m.text || "";
                return {
                    number: ayahNum,
                    text: cleanTranslation(firstTranslation),
                    numberInSurah: ayahNum,
                    surah: {
                        number: surahNum,
                        name: surah?.name || "",
                        englishName: surah?.englishName || `Surah ${surahNum}`,
                    },
                };
            });
            setSearchResults(results);
        } catch (err) {
            toast.error("Search failed");
            setSearchResults([]);
        } finally {
            setIsSearching(false);
        }
    };

    // Audio playback
    const currentPlayingVerse = useMemo(() => {
        if (nowPlaying?.source !== "verses") return null;
        const index = verses.findIndex((v) => v.surahNumber === nowPlaying.surah.number && v.number === nowPlaying.ayah);
        return index === -1 ? null : index;
    }, [nowPlaying, verses]);
    const isPlaying = currentPlayingVerse !== null && playerStatus === "playing";
    const showsCurrent = currentPlayingVerse !== null;
    useEffect(() => {
        setReaderBar(showsCurrent);
        return () => setReaderBar(false);
    }, [showsCurrent, setReaderBar]);

    const recited = currentPlayingVerse === null ? null : verses[currentPlayingVerse];
    const { away: awayFromRecitation, startFollow, returnToVerse } = useFollowRecitation(
        recited && !loading ? `ayah-${recited.surahNumber}-${recited.number}` : null,
        verses,
        verseBarRef,
        target?.ayah ? `${target.surah}:${target.ayah}` : null,
    );

    const playVerse = (verseIndex: number) => {
        // Pausing leaves the page where it is.
        if (!(verseIndex === currentPlayingVerse && isPlaying)) startFollow(verseIndex === currentPlayingVerse);
        if (verseIndex === currentPlayingVerse) {
            player.toggle();
            return;
        }
        player.playVerses(verses.map((v) => ({ surah: v.surahNumber, ayah: v.number, url: v.audio ?? "" })), verseIndex);
    };

    const togglePlayPause = () => playVerse(currentPlayingVerse ?? 0);

    const playNext = () => {
        startFollow(false);
        player.next();
    };

    const playPrevious = () => {
        startFollow(false);
        player.previous();
    };

    // Navigation handlers
    const handleSurahChange = (value: string) => {
        const selected = surahs.find(s => s.number.toString() === value);
        if (selected) {
            setCurrentSurah(selected);
            setViewMode("surah");
        }
    };

    const goToSearchResult = (result: SearchResult) => {
        setViewMode("surah");
        setShowSearchResults(false);
        setSearchQuery("");
        navigate(`/quran/${result.surah.number}/${result.numberInSurah}`);
    };

    const goToBookmark = (bookmark: Bookmark) => {
        setViewMode("surah");
        setShowBookmarks(false);
        navigate(`/quran/${bookmark.surahNumber}/${bookmark.verseNumber}`);
    };

    // Get current translation names
    const getTranslationName = (id: string) => {
        const trans = TRANSLATIONS.find(t => t.id === id);
        return trans ? `${trans.name} (${trans.language})` : id;
    };

    // Get current reciter name
    const getCurrentReciterName = () => {
        const reciter = RECITERS.find(r => r.id === selectedReciter);
        return reciter?.name || "Select Reciter";
    };

    // Juz, page and other views mix surahs, so the name comes from the verse itself.
    const verseLabel = (verse: VerseData) => `${getSurah(verse.surahNumber)?.englishName ?? "Quran"} ${verse.surahNumber}:${verse.number}`;

    const copyVerseToClipboard = (verse: VerseData) => {
        copyText(`${verseLabel(verse)}\n${verse.arabic}\n\n${verse.english}`)
            .then(() => {
                setCopiedVerseId(verse.globalNumber);
                toast.success("Verse copied to clipboard");
                setTimeout(() => setCopiedVerseId(null), 2000);
            })
            .catch(() => toast.error("Could not copy the verse"));
    };

    const shareVerse = (verse: VerseData) => {
        shareText("Quran Verse", `${verseLabel(verse)}\n${verse.english}`, `https://masteringquran.com/quran/${verse.surahNumber}/${verse.number}`)
            .then((result) => {
                if (result === "unsupported") copyVerseToClipboard(verse);
            })
            .catch((e: unknown) => {
                if ((e as { name?: string })?.name !== "AbortError") copyVerseToClipboard(verse);
            });
    };

    return (
        <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20 pb-32">
            <SEO
                title={
                    currentSurah && viewMode === "surah" && targetFromPath?.ayah && targetFromPath.surah === currentSurah.number
                        ? quranTitle(`Surah ${currentSurah.englishName} ${currentSurah.number}:${targetFromPath.ayah} - Translation and Tafsir`)
                        : currentSurah && viewMode === "surah"
                          ? quranTitle(`Surah ${currentSurah.englishName} (${currentSurah.number}) - Arabic, Translation and Tafsir`)
                          : "Quran Reader | Word-by-Word Translation and Tafsir"
                }
                description={
                    currentSurah && viewMode === "surah" && targetFromPath?.ayah && targetFromPath.surah === currentSurah.number
                        ? `Read Quran ${currentSurah.number}:${targetFromPath.ayah} from Surah ${currentSurah.englishName} in Arabic with English translation, word-by-word study, audio recitation and 10 tafsirs.`
                        : currentSurah && viewMode === "surah"
                          ? `Read Surah ${currentSurah.englishName} (${currentSurah.englishNameTranslation}), chapter ${currentSurah.number} of the Quran, ${currentSurah.numberOfAyahs} verses, in Arabic with English translation, word-by-word study, audio recitation and 10 tafsirs.`
                          : "Read the Holy Quran in Uthmani script with word-by-word study, tajweed, audio recitation, 17 translations, bookmarks, notes, and 10 English tafsirs."
                }
                canonicalPath={
                    currentSurah && viewMode === "surah"
                        ? targetFromPath?.ayah && targetFromPath.surah === currentSurah.number
                            ? `/quran/${currentSurah.number}/${targetFromPath.ayah}`
                            : `/quran/${currentSurah.number}`
                        : "/quran"
                }
            />

            {/* Reader hero */}
            <div className="relative overflow-hidden bg-gradient-to-br from-emerald-950 via-[#0B2545] to-teal-950 text-white">
                {/* Decorative Islamic geometric pattern overlay */}
                <div className="absolute inset-0">
                    <svg className="absolute inset-0 w-full h-full opacity-10" viewBox="0 0 100 100" preserveAspectRatio="none">
                        <defs>
                            <pattern id="islamic-pattern" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
                                <path d="M10 0 L20 10 L10 20 L0 10 Z" fill="none" stroke="white" strokeWidth="0.5"/>
                                <circle cx="10" cy="10" r="3" fill="none" stroke="white" strokeWidth="0.3"/>
                            </pattern>
                        </defs>
                        <rect width="100%" height="100%" fill="url(#islamic-pattern)"/>
                    </svg>
                </div>

                <div className="relative z-10 px-4 py-3 sm:px-6 md:py-4">
                    <div className="mx-auto max-w-4xl space-y-2 text-center">
                        <h1 className="text-xl font-bold tracking-tight text-white md:text-3xl" style={{ fontFamily: "'Playfair Display', serif" }}>
                            The Holy Quran
                        </h1>

                        <p className="hidden mx-auto max-w-2xl text-base font-light leading-relaxed text-emerald-100/90 md:text-xl">
                            "This is the Book about which there is no doubt, a guidance for those conscious of Allah."
                            <span className="block mt-2 text-sm text-emerald-300/70">— Surah Al-Baqarah 2:2</span>
                        </p>

                        {/* Search Bar */}
                        <form onSubmit={handleSearch} className="mx-auto mt-2 max-w-2xl">
                            <div className="relative group">
                                <div className="absolute -inset-1 bg-gradient-to-r from-emerald-400 to-teal-400 rounded-2xl blur opacity-25 group-hover:opacity-40 transition duration-500"></div>
                                <div className="relative flex gap-2 rounded-2xl border border-white/20 bg-white/10 p-2 shadow-2xl shadow-black/10 backdrop-blur-xl">
                                    <Input
                                        type="text"
                                        aria-label="Search the Quran in English"
                                        placeholder="Search the Quran in English..."
                                        className="flex-1 bg-transparent border-0 text-white placeholder:text-emerald-200/50 focus-visible:ring-0 focus-visible:ring-offset-0 text-base md:text-lg"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                    />
                                    {searchQuery && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            aria-label="Clear search"
                                            onClick={() => { setSearchQuery(""); setShowSearchResults(false); }}
                                            className="text-emerald-200 hover:text-white hover:bg-white/10"
                                        >
                                            <X className="h-5 w-5" />
                                        </Button>
                                    )}
                                    <Button
                                        type="submit"
                                        aria-label="Search Quran"
                                        className="bg-emerald-500 hover:bg-emerald-400 text-white px-6 rounded-lg shadow-lg shadow-emerald-500/30 transition-all duration-300 hover:shadow-emerald-400/40"
                                        disabled={isSearching}
                                    >
                                        {isSearching ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                                    </Button>
                                </div>
                            </div>
                        </form>

                        {/* Quick Stats */}
                        <div className="hidden">
                            {[
                                { label: "114 Surahs", icon: BookOpen },
                                { label: "30 Juz", icon: Layers },
                                { label: "604 Pages", icon: BookOpen },
                                { label: `${RECITERS.length}+ Reciters`, icon: Mic },
                            ].map((stat, i) => (
                                <div
                                    key={i}
                                    className="flex cursor-default items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-2 text-xs backdrop-blur-sm transition-colors hover:bg-white/20 md:px-4 md:text-sm"
                                >
                                    <stat.icon className="w-4 h-4 text-emerald-300" />
                                    <span>{stat.label}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="absolute inset-x-0 bottom-0 h-px bg-white/10" />
            </div>

            {/* Main Content */}
            <div className="relative z-10 mx-auto max-w-6xl px-4 pt-4 sm:px-6">

                {/* Search Results Modal */}
                {showSearchResults && (
                    <div className="mb-8 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl shadow-emerald-500/10 border border-emerald-100 dark:border-slate-800 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-300">
                        <div className="p-5 border-b border-emerald-100 dark:border-slate-800 bg-gradient-to-r from-emerald-50 to-transparent dark:from-emerald-950/30 flex justify-between items-center">
                            <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                <Search className="h-5 w-5 text-emerald-600" />
                                Search Results {searchResults.length > 0 && <Badge className="bg-emerald-100 text-emerald-700">{searchResults.length}</Badge>}
                            </h3>
                            <Button variant="ghost" size="icon" aria-label="Close search results" onClick={() => setShowSearchResults(false)} className="hover:bg-emerald-100 dark:hover:bg-emerald-900/30">
                                <X className="h-5 w-5" />
                            </Button>
                        </div>
                        <div className="max-h-96 overflow-y-auto">
                            {searchResults.length > 0 ? (
                                searchResults.map((result, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => goToSearchResult(result)}
                                        className="w-full p-5 text-left hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border-b border-slate-100 dark:border-slate-800 last:border-0 transition-colors group"
                                    >
                                        <div className="flex items-start gap-4">
                                            <Badge className="shrink-0 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-200 transition-colors">
                                                {result.surah.englishName} {result.numberInSurah}
                                            </Badge>
                                            <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                                {result.text}
                                            </p>
                                        </div>
                                    </button>
                                ))
                            ) : (
                                <div className="p-12 text-center">
                                    <Search className="h-12 w-12 mx-auto text-slate-300 mb-4" />
                                    <p className="text-slate-500">{isSearching ? "Searching..." : "No results found"}</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Bookmarks Panel */}
                {showBookmarks && (
                    <div className="mb-8 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl shadow-amber-500/10 border border-amber-100 dark:border-slate-800 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-300">
                        <div className="p-5 border-b border-amber-100 dark:border-slate-800 bg-gradient-to-r from-amber-50 to-transparent dark:from-amber-950/30 flex justify-between items-center">
                            <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                <BookmarkCheck className="h-5 w-5 text-amber-600" />
                                Your Bookmarks <Badge className="bg-amber-100 text-amber-700">{bookmarks.length}</Badge>
                            </h3>
                            <Button variant="ghost" size="icon" aria-label="Close bookmarks" onClick={() => setShowBookmarks(false)} className="hover:bg-amber-100 dark:hover:bg-amber-900/30">
                                <X className="h-5 w-5" />
                            </Button>
                        </div>
                        <div className="max-h-64 overflow-y-auto">
                            {bookmarks.length > 0 ? (
                                bookmarks.map((bookmark, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => goToBookmark(bookmark)}
                                        className="w-full p-5 text-left hover:bg-amber-50 dark:hover:bg-amber-900/20 border-b border-slate-100 dark:border-slate-800 last:border-0 transition-colors"
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                                <Bookmark className="h-4 w-4 text-amber-500" />
                                                {bookmark.surahName} - Verse {bookmark.verseNumber}
                                            </span>
                                            <span className="text-xs text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-full">
                                                {new Date(bookmark.timestamp).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </button>
                                ))
                            ) : (
                                <div className="p-12 text-center">
                                    <Bookmark className="h-12 w-12 mx-auto text-slate-300 mb-4" />
                                    <p className="text-slate-500">No bookmarks yet</p>
                                    <p className="text-sm text-slate-400 mt-1">Click the bookmark icon on any verse to save it</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Controls Section */}
                <div className="mb-3 rounded-[1.5rem] border border-slate-200/80 bg-white/90 px-3 pb-1 pt-3 shadow-xl shadow-slate-900/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 md:px-6 md:pb-3 md:pt-6">
                    {/* View mode selector. This changes the reader controls rather than revealing tab panels. */}
                    <div role="group" aria-label="Quran navigation mode" className="mx-auto mb-3 grid w-full max-w-md grid-cols-4 gap-1 rounded-xl bg-emerald-50 p-1 dark:bg-emerald-950/30">
                        {(["surah", "juz", "page"] as const).map((mode) => (
                            <button
                                key={mode}
                                type="button"
                                aria-pressed={viewMode === mode}
                                onClick={() => setViewMode(mode)}
                                className={`min-h-9 rounded-lg px-2 py-1.5 text-xs font-medium capitalize transition-all ${
                                    viewMode === mode
                                        ? "bg-white text-slate-950 shadow-md dark:bg-slate-800 dark:text-white"
                                        : "text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
                                }`}
                            >
                                {mode}
                            </button>
                        ))}
                        {/* Hizb, Rub and Manzil are used less often: keep them one tap away. */}
                        <select
                            aria-label="More ways to navigate"
                            value={viewMode === "hizb" || viewMode === "rub" || viewMode === "manzil" ? viewMode : ""}
                            onChange={(e) => e.target.value && setViewMode(e.target.value as typeof viewMode)}
                            className={`min-h-9 cursor-pointer rounded-lg border-0 bg-transparent px-1 text-center text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                                viewMode === "hizb" || viewMode === "rub" || viewMode === "manzil"
                                    ? "bg-white text-slate-950 shadow-md dark:bg-slate-800 dark:text-white"
                                    : "text-slate-600 dark:text-slate-400"
                            }`}
                        >
                            <option value="" disabled>More</option>
                            <option value="hizb">Hizb</option>
                            <option value="rub">Rub</option>
                            <option value="manzil">Manzil</option>
                        </select>
                    </div>

                    {/* Navigation Controls */}
                    <div className="mb-3 flex flex-wrap items-center justify-center gap-3 md:gap-4">
                        {viewMode === "surah" && (
                            <Select value={currentSurah?.number.toString()} onValueChange={handleSurahChange}>
                                <SelectTrigger aria-label="Surah" className="w-full md:w-[320px] h-12 bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl shadow-sm">
                                    <SelectValue placeholder="Select Surah" />
                                </SelectTrigger>
                                <SelectContent className="max-h-[400px]">
                                    {surahs.map((surah) => (
                                        <SelectItem key={surah.number} value={surah.number.toString()}>
                                            <span className="flex items-center gap-3">
                                                <span className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-sm font-medium">
                                                    {surah.number}
                                                </span>
                                                <span className="font-medium">{surah.englishName}</span>
                                                <span className="text-slate-600 dark:text-slate-300 text-base font-amiri">{surah.name}</span>
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}

                        {viewMode === "juz" && (
                            <div className="flex items-center gap-3">
                                <Button
                                    variant="outline"
                                    size="icon"
                                    aria-label="Previous juz" onClick={() => setCurrentJuz(Math.max(1, currentJuz - 1))}
                                    disabled={currentJuz === 1}
                                    className="h-12 w-12 rounded-xl shadow-sm"
                                >
                                    <ChevronLeft className="h-5 w-5" />
                                </Button>
                                <Select value={currentJuz.toString()} onValueChange={(v) => setCurrentJuz(parseInt(v))}>
                                    <SelectTrigger aria-label="Juz" className="w-[180px] h-12 bg-slate-50 dark:bg-slate-800 rounded-xl shadow-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Array.from({ length: 30 }, (_, i) => i + 1).map((juz) => (
                                            <SelectItem key={juz} value={juz.toString()}>
                                                <span className="flex items-center gap-2">
                                                    <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs">
                                                        {juz}
                                                    </span>
                                                    Juz {juz}
                                                </span>
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    aria-label="Next juz" onClick={() => setCurrentJuz(Math.min(30, currentJuz + 1))}
                                    disabled={currentJuz === 30}
                                    className="h-12 w-12 rounded-xl shadow-sm"
                                >
                                    <ChevronRight className="h-5 w-5" />
                                </Button>
                            </div>
                        )}

                        {viewMode === "hizb" && (
                            <div className="flex items-center gap-3">
                                <Button variant="outline" size="icon" aria-label="Previous hizb" onClick={() => setCurrentHizb(Math.max(1, currentHizb - 1))} disabled={currentHizb === 1} className="h-12 w-12 rounded-xl shadow-sm">
                                    <ChevronLeft className="h-5 w-5" />
                                </Button>
                                <Select value={currentHizb.toString()} onValueChange={(v) => setCurrentHizb(parseInt(v))}>
                                    <SelectTrigger aria-label="Hizb" className="w-[180px] h-12 bg-slate-50 dark:bg-slate-800 rounded-xl shadow-sm"><SelectValue /></SelectTrigger>
                                    <SelectContent className="max-h-[300px]">
                                        {Array.from({ length: 60 }, (_, i) => i + 1).map((hizb) => (
                                            <SelectItem key={hizb} value={hizb.toString()}>Hizb {hizb}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button variant="outline" size="icon" aria-label="Next hizb" onClick={() => setCurrentHizb(Math.min(60, currentHizb + 1))} disabled={currentHizb === 60} className="h-12 w-12 rounded-xl shadow-sm">
                                    <ChevronRight className="h-5 w-5" />
                                </Button>
                            </div>
                        )}

                        {viewMode === "rub" && (
                            <div className="flex items-center gap-3">
                                <Button variant="outline" size="icon" aria-label="Previous rub" onClick={() => setCurrentRub(Math.max(1, currentRub - 1))} disabled={currentRub === 1} className="h-12 w-12 rounded-xl shadow-sm">
                                    <ChevronLeft className="h-5 w-5" />
                                </Button>
                                <Select value={currentRub.toString()} onValueChange={(v) => setCurrentRub(parseInt(v))}>
                                    <SelectTrigger aria-label="Rub al-Hizb" className="w-[200px] h-12 bg-slate-50 dark:bg-slate-800 rounded-xl shadow-sm"><SelectValue /></SelectTrigger>
                                    <SelectContent className="max-h-[300px]">
                                        {Array.from({ length: 240 }, (_, i) => i + 1).map((rub) => (
                                            <SelectItem key={rub} value={rub.toString()}>Rub al-Hizb {rub}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button variant="outline" size="icon" aria-label="Next rub" onClick={() => setCurrentRub(Math.min(240, currentRub + 1))} disabled={currentRub === 240} className="h-12 w-12 rounded-xl shadow-sm">
                                    <ChevronRight className="h-5 w-5" />
                                </Button>
                            </div>
                        )}

                        {viewMode === "manzil" && (
                            <div className="flex items-center gap-3">
                                <Button variant="outline" size="icon" aria-label="Previous manzil" onClick={() => setCurrentManzil(Math.max(1, currentManzil - 1))} disabled={currentManzil === 1} className="h-12 w-12 rounded-xl shadow-sm">
                                    <ChevronLeft className="h-5 w-5" />
                                </Button>
                                <Select value={currentManzil.toString()} onValueChange={(v) => setCurrentManzil(parseInt(v))}>
                                    <SelectTrigger aria-label="Manzil" className="w-[180px] h-12 bg-slate-50 dark:bg-slate-800 rounded-xl shadow-sm"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Array.from({ length: 7 }, (_, i) => i + 1).map((manzil) => (
                                            <SelectItem key={manzil} value={manzil.toString()}>Manzil {manzil}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button variant="outline" size="icon" aria-label="Next manzil" onClick={() => setCurrentManzil(Math.min(7, currentManzil + 1))} disabled={currentManzil === 7} className="h-12 w-12 rounded-xl shadow-sm">
                                    <ChevronRight className="h-5 w-5" />
                                </Button>
                            </div>
                        )}

                        {viewMode === "page" && (
                            <div className="flex items-center gap-3">
                                <Button
                                    variant="outline"
                                    size="icon"
                                    aria-label="Previous page" onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                                    disabled={currentPage === 1}
                                    className="h-12 w-12 rounded-xl shadow-sm"
                                >
                                    <ChevronLeft className="h-5 w-5" />
                                </Button>
                                <Select value={currentPage.toString()} onValueChange={(v) => setCurrentPage(parseInt(v))}>
                                    <SelectTrigger aria-label="Page" className="w-[180px] h-12 bg-slate-50 dark:bg-slate-800 rounded-xl shadow-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-[300px]">
                                        {Array.from({ length: 604 }, (_, i) => i + 1).map((page) => (
                                            <SelectItem key={page} value={page.toString()}>
                                                Page {page}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    aria-label="Next page" onClick={() => setCurrentPage(Math.min(604, currentPage + 1))}
                                    disabled={currentPage === 604}
                                    className="h-12 w-12 rounded-xl shadow-sm"
                                >
                                    <ChevronRight className="h-5 w-5" />
                                </Button>
                            </div>
                        )}

                    </div>
                    <details className="group/settings">
                        <summary className="cursor-pointer min-h-11 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">Reading settings</summary>
                        <div className="flex flex-wrap gap-2 pt-3">
                        <Button
                            aria-label="Tajweed"
                            aria-pressed={showTajweed}
                            variant={showTajweed ? "default" : "outline"}
                            onClick={() => setShowTajweed(!showTajweed)}
                            className={`h-12 px-5 rounded-xl gap-2 transition-all ${
                                showTajweed ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-lg shadow-rose-500/30' : 'hover:bg-rose-50 dark:hover:bg-rose-900/20'
                            }`}
                        >
                            <Star className="h-5 w-5" />
                            <span>Tajweed</span>
                        </Button>
                        <Button
                            aria-label="Beginner"
                            aria-pressed={beginnerMode}
                            variant={beginnerMode ? "default" : "outline"}
                            onClick={() => {
                                const next = !beginnerMode;
                                setBeginnerMode(next);
                                if (next) {
                                    setShowWordByWord(true);
                                    setShowTajweed(true);
                                    setShowTafsir(false);
                                }
                            }}
                            className={`h-12 px-5 rounded-xl gap-2 transition-all ${
                                beginnerMode ? 'bg-sky-500 hover:bg-sky-600 text-white shadow-lg shadow-sky-500/30' : 'hover:bg-sky-50 dark:hover:bg-sky-900/20'
                            }`}
                        >
                            <Sparkles className="h-5 w-5" />
                            <span>Beginner</span>
                        </Button>
                        <Button
                            aria-label="Word by Word"
                            aria-pressed={showWordByWord}
                            variant={showWordByWord ? "default" : "outline"}
                            onClick={() => setShowWordByWord(!showWordByWord)}
                            className={`h-12 px-5 rounded-xl gap-2 transition-all ${
                                showWordByWord ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/30' : 'hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
                            }`}
                        >
                            <Layers className="h-5 w-5" />
                            <span>Word by Word</span>
                        </Button>
                        <Button
                            aria-label="Tafsir"
                            aria-pressed={showTafsir}
                            variant={showTafsir ? "default" : "outline"}
                            onClick={() => setShowTafsir(!showTafsir)}
                            className={`h-12 px-5 rounded-xl gap-2 transition-all ${
                                showTafsir ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/30' : 'hover:bg-amber-50 dark:hover:bg-amber-900/20'
                            }`}
                        >
                            <BookOpen className="h-5 w-5" />
                            <span>Tafsir</span>
                        </Button>
                        <Button
                            aria-label="Bookmarks"
                            aria-pressed={showBookmarks}
                            variant={showBookmarks ? "default" : "outline"}
                            onClick={() => setShowBookmarks(!showBookmarks)}
                            className={`h-12 px-5 rounded-xl gap-2 transition-all ${
                                showBookmarks ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/30' : 'hover:bg-amber-50 dark:hover:bg-amber-900/20'
                            }`}
                        >
                            <Bookmark className="h-5 w-5" />
                            <span>Bookmarks</span>
                            {bookmarks.length > 0 && (
                                <Badge variant="secondary" className="ml-1 h-5 px-2 text-xs">
                                    {bookmarks.length}
                                </Badge>
                            )}
                        </Button>
                    </div>

                    {/* Reciter & Translation Controls */}
                    <div className="grid sm:grid-cols-3 gap-4 pt-6 border-t border-slate-100 dark:border-slate-800">
                        <div className="space-y-2">
                            <label className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                                <Mic className="h-4 w-4 text-emerald-500" />
                                Reciter
                            </label>
                            <ReciterPicker value={selectedReciter} onChange={setSelectedReciter} />
                        </div>

                        <div className="space-y-2">
                            <label className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                                <Languages className="h-4 w-4 text-blue-500" />
                                Primary Translation
                            </label>
                            <Select value={selectedTranslation} onValueChange={setSelectedTranslation}>
                                <SelectTrigger aria-label="Primary translation" className="w-full h-11 bg-slate-50 dark:bg-slate-800 rounded-xl">
                                    <SelectValue placeholder="Translation 1" />
                                </SelectTrigger>
                                <SelectContent>
                                    {TRANSLATIONS.map((trans) => (
                                        <SelectItem key={trans.id} value={trans.id}>
                                            <span className="flex items-center gap-2">
                                                <Badge variant="outline" className="text-xs">{trans.language}</Badge>
                                                {trans.name}
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2">
                            <label className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                                <Languages className="h-4 w-4 text-indigo-500" />
                                Secondary Translation
                            </label>
                            <Select value={secondaryTranslation} onValueChange={setSecondaryTranslation}>
                                <SelectTrigger aria-label="Secondary translation" className="w-full h-11 bg-slate-50 dark:bg-slate-800 rounded-xl">
                                    <SelectValue placeholder="Translation 2" />
                                </SelectTrigger>
                                <SelectContent>
                                    {TRANSLATIONS.map((trans) => (
                                        <SelectItem key={trans.id} value={trans.id}>
                                            <span className="flex items-center gap-2">
                                                <Badge variant="outline" className="text-xs">{trans.language}</Badge>
                                                {trans.name}
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {/* Tafsir Edition dropdown — only visible when Tafsir is on */}
                    {showTafsir && (
                        <div className="pt-4 animate-in fade-in slide-in-from-top-2 duration-200">
                            <div className="space-y-2 max-w-md">
                                <label className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                                    <BookOpen className="h-4 w-4 text-amber-500" />
                                    Tafsir Edition
                                </label>
                                <Select value={selectedTafsir} onValueChange={setSelectedTafsir}>
                                    <SelectTrigger aria-label="Tafsir edition" className="w-full h-11 bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/40 rounded-xl">
                                        <SelectValue placeholder="Select Tafsir" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {TAFSIRS.map((t) => (
                                            <SelectItem key={t.slug} value={t.slug}>
                                                {t.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    )}
                    </details>
                </div>

                {/* Surah Info Card */}
                {viewMode === "surah" && currentSurah && (
                    <div className="mb-4 animate-in fade-in duration-500">
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white/90 px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 md:px-5">
                            <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-3">
                            <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100 font-serif">
                                {currentSurah.englishName}
                            </h2>
                            <p className="text-2xl md:text-3xl font-amiri text-emerald-700 dark:text-emerald-400" dir="rtl" lang="ar">
                                {currentSurah.name}
                            </p>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                                <Badge variant="outline" className="px-2 py-1 text-slate-600 border-slate-300">
                                    {currentSurah.englishNameTranslation}
                                </Badge>
                                <Badge className={`px-2 py-1 ${currentSurah.revelationType === 'Meccan' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                                    {currentSurah.revelationType}
                                </Badge>
                                <Badge variant="outline" className="px-2 py-1 text-emerald-600 border-emerald-300">
                                    {currentSurah.numberOfAyahs} Verses
                                </Badge>
                            </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                            <Button
                                onClick={toggleFullSurahAudio}
                                disabled={fullSurahLoading}
                                className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-4 py-2 rounded-xl shadow-md sm:px-6"
                            >
                                {fullSurahLoading ? (
                                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…</>
                                ) : fullSurahPlaying ? (
                                    <><Pause className="mr-2 h-4 w-4" /> Pause full surah</>
                                ) : (
                                    <><Play className="mr-2 h-4 w-4" /> Play<span className="hidden sm:inline">&nbsp;whole</span>&nbsp;surah</>
                                )}
                            </Button>
                            <AddToPlaylist surah={currentSurah.number} surahName={currentSurah.englishName} />
                            </div>
                        </div>
                    </div>
                )}

                {/* Juz/Page Info */}
                {viewMode === "juz" && (
                    <div className="text-center mb-10">
                        <div className="inline-block bg-white dark:bg-slate-900 rounded-2xl px-10 py-6 shadow-xl shadow-emerald-500/5 border border-emerald-100 dark:border-slate-800">
                            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                Juz {currentJuz}
                            </h2>
                            <p className="text-slate-500 mt-1">{verses.length} verses</p>
                        </div>
                    </div>
                )}

                {viewMode === "hizb" && (
                    <div className="text-center mb-10">
                        <div className="inline-block bg-white dark:bg-slate-900 rounded-2xl px-10 py-6 shadow-xl shadow-emerald-500/5 border border-emerald-100 dark:border-slate-800">
                            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                Hizb {currentHizb}
                            </h2>
                            <p className="text-slate-500 mt-1">{verses.length} verses</p>
                        </div>
                    </div>
                )}

                {viewMode === "rub" && (
                    <div className="text-center mb-10">
                        <div className="inline-block bg-white dark:bg-slate-900 rounded-2xl px-10 py-6 shadow-xl shadow-emerald-500/5 border border-emerald-100 dark:border-slate-800">
                            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                Rub al-Hizb {currentRub}
                            </h2>
                            <p className="text-slate-500 mt-1">{verses.length} verses · quarter of Hizb {Math.ceil(currentRub / 4)}</p>
                        </div>
                    </div>
                )}

                {viewMode === "manzil" && (
                    <div className="text-center mb-10">
                        <div className="inline-block bg-white dark:bg-slate-900 rounded-2xl px-10 py-6 shadow-xl shadow-emerald-500/5 border border-emerald-100 dark:border-slate-800">
                            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                Manzil {currentManzil}
                            </h2>
                            <p className="text-slate-500 mt-1">{verses.length} verses · weekly reading day {currentManzil} of 7</p>
                        </div>
                    </div>
                )}

                {viewMode === "page" && (
                    <div className="text-center mb-10">
                        <div className="inline-block bg-white dark:bg-slate-900 rounded-2xl px-10 py-6 shadow-xl shadow-emerald-500/5 border border-emerald-100 dark:border-slate-800">
                            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                Page {currentPage}
                            </h2>
                            <p className="text-slate-500 mt-1">{verses.length} verses</p>
                        </div>
                    </div>
                )}

                {/* Content */}
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-4">
                        <div className="relative">
                            <div className="absolute inset-0 bg-emerald-400/20 rounded-full blur-xl animate-pulse"></div>
                            <Loader2 className="h-12 w-12 animate-spin text-emerald-600 relative" />
                        </div>
                        <p className="text-slate-500 font-medium">Loading verses...</p>
                    </div>
                ) : error ? (
                    <div className="text-center py-24">
                        <div className="inline-block bg-red-50 dark:bg-red-950/30 rounded-2xl p-10">
                            <AlertCircle className="h-16 w-16 mx-auto mb-4 text-red-400" />
                            <p className="text-red-600 dark:text-red-400 font-medium mb-4">{error}</p>
                            <Button variant="outline" className="border-red-200 text-red-600 hover:bg-red-50" onClick={() => window.location.reload()}>
                                Try Again
                            </Button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-5">
                        {/* Tajweed legend */}
                        {showTajweed && (
                            <div className="p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/10 border border-rose-100 dark:border-rose-900/30">
                                <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider mb-2">
                                    Tajweed rules
                                </p>
                                <TajweedLegend />
                            </div>
                        )}

                        {beginnerMode && (
                            <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-4 dark:border-sky-900/40 dark:bg-sky-950/20">
                                <p className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">Beginner mode</p>
                                <p className="mt-1 text-sm leading-6 text-slate-700 dark:text-slate-300">
                                    Larger Arabic text, word-by-word practice, tajweed colors, and fewer study distractions. Tap the play button on each verse to listen first, then read along slowly.
                                </p>
                            </div>
                        )}

                        {/* Bismillah */}
                        {viewMode === "surah" && currentSurah?.number !== 1 && currentSurah?.number !== 9 && (
                            <div className="text-center py-10 mb-4">
                                <div className="inline-block bg-white dark:bg-slate-900 rounded-2xl px-5 md:px-12 py-8 shadow-lg border border-emerald-100 dark:border-slate-800">
                                    <p className="font-amiri text-3xl md:text-5xl text-emerald-800 dark:text-emerald-300 leading-[2.2]">
                                        بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                                    </p>
                                    <p className="text-slate-500 text-sm mt-4">In the name of Allah, the Most Gracious, the Most Merciful</p>
                                </div>
                            </div>
                        )}

                        {verses.map((verse, index) => (
                            <Card
                                key={`${verse.globalNumber}-${index}`}
                                id={`ayah-${verse.surahNumber}-${verse.number}`}
                                // Long sections (a Manzil can hold 1,600 verses): skip drawing what is off screen.
                                style={verses.length > 300 ? { contentVisibility: "auto", containIntrinsicSize: "auto 480px" } : undefined}
                                className={`overflow-hidden transition-all duration-500 group ${
                                    highlightVerse === verse.number
                                        ? 'ring-2 ring-amber-400 shadow-2xl shadow-amber-400/20 scroll-mt-24'
                                        : currentPlayingVerse === index
                                        ? 'ring-2 ring-emerald-500 shadow-2xl shadow-emerald-500/20 scale-[1.01]'
                                        : 'hover:shadow-xl hover:shadow-slate-200/50 dark:hover:shadow-none border-slate-200/80 dark:border-slate-800'
                                } ${verse.isSajda ? 'border-l-4 border-l-amber-400 bg-gradient-to-r from-amber-50/50 to-transparent dark:from-amber-950/20' : 'bg-white dark:bg-slate-900'}`}
                            >
                                <CardContent className="p-4 md:p-8 space-y-3 md:space-y-6">
                                    {/* Header */}
                                    <div className="flex justify-between items-center">
                                        <div className="flex items-center gap-3">
                                            <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-100 to-emerald-50 dark:from-emerald-900/50 dark:to-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-lg font-semibold shadow-sm">
                                                {verse.number}
                                            </span>
                                            {verse.isSajda && (
                                                <Badge className="bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 border-0 px-3 py-1.5 gap-1.5 shadow-sm">
                                                    <Star className="h-3.5 w-3.5 fill-amber-500" />
                                                    Sajda Verse
                                                </Badge>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className={`h-10 w-10 rounded-xl transition-all ${isBookmarked(verse.surahNumber, verse.number)
                                                    ? 'text-amber-500 bg-amber-50 dark:bg-amber-900/30'
                                                    : 'text-slate-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/30'}`}
                                                aria-label={`${isBookmarked(verse.surahNumber, verse.number) ? "Remove bookmark for" : "Bookmark"} verse ${verse.surahNumber}:${verse.number}`}
                                                aria-pressed={isBookmarked(verse.surahNumber, verse.number)}
                                                onClick={() => saveBookmark(verse.surahNumber, verse.number, surahs.find(s => s.number === verse.surahNumber)?.englishName || '')}
                                            >
                                                {isBookmarked(verse.surahNumber, verse.number) ? (
                                                    <BookmarkCheck className="h-5 w-5" />
                                                ) : (
                                                    <Bookmark className="h-5 w-5" />
                                                )}
                                            </Button>
                                            {verse.audio && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className={`h-10 w-10 rounded-xl transition-all ${currentPlayingVerse === index && isPlaying
                                                        ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30'
                                                        : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30'}`}
                                                    aria-label={`${currentPlayingVerse === index && isPlaying ? "Pause" : "Play"} verse ${verse.surahNumber}:${verse.number}`}
                                                    onClick={() => playVerse(index)}
                                                >
                                                    {currentPlayingVerse === index && isPlaying ? (
                                                        <Pause className="h-5 w-5" />
                                                    ) : (
                                                        <Play className="h-5 w-5" />
                                                    )}
                                                </Button>
                                            )}
                                            <Link
                                                to={`/share?verse=${verse.surahNumber}:${verse.number}`}
                                                title="Share as image"
                                                aria-label="Share this verse as an image"
                                                className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-all"
                                            >
                                                <Share2 className="h-5 w-5" />
                                            </Link>
                                        </div>
                                    </div>

                                    {/* Arabic Text */}
                                    <div className="text-right py-3 md:py-6 px-3 md:px-4 bg-gradient-to-r from-transparent via-emerald-50/50 to-emerald-50 dark:via-emerald-950/20 dark:to-emerald-950/30 rounded-xl">
                                        {showWordByWord && verse.words && verse.words.length ? (
                                            <WordByWordVerse words={verse.words} />
                                        ) : showTajweed && verse.arabicTajweed ? (
                                            <TajweedText
                                                html={verse.arabicTajweed}
                                                className={cn(
                                                    "font-amiri text-slate-900 selection:bg-emerald-200 dark:text-slate-100 dark:selection:bg-emerald-800",
                                                    beginnerMode ? "text-[2.5rem] md:text-[3.25rem] lg:text-[3.5rem]" : "text-[2.125rem] md:text-[2.5rem] lg:text-5xl",
                                                    "leading-[2.6]",
                                                )}
                                            />
                                        ) : (
                                            <p
                                                className={cn(
                                                    "font-amiri text-slate-900 selection:bg-emerald-200 dark:text-slate-100 dark:selection:bg-emerald-800",
                                                    beginnerMode ? "text-[2.5rem] md:text-[3.25rem] lg:text-[3.5rem]" : "text-[2.125rem] md:text-[2.5rem] lg:text-5xl",
                                                    "leading-[2.6]",
                                                )}
                                                dir="rtl"
                                            >
                                                {verse.arabic}
                                            </p>
                                        )}
                                    </div>

                                    {/* Translations */}
                                    <div className="grid md:grid-cols-2 gap-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                                        <div className="space-y-3">
                                            <div className="flex items-center gap-2">
                                                <div className="w-1 h-4 bg-blue-500 rounded-full"></div>
                                                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                                                    {getTranslationName(selectedTranslation)}
                                                </p>
                                            </div>
                                            <p className={cn("text-slate-700 dark:text-slate-300", translationStyle(selectedTranslation).className)} dir={translationStyle(selectedTranslation).dir}>
                                                {verse.english}
                                            </p>
                                        </div>
                                        <div className="space-y-3">
                                            <div className={cn("flex items-center gap-2", translationStyle(secondaryTranslation).rtl ? "justify-end" : "flex-row-reverse justify-end")}>
                                                <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                                                    {getTranslationName(secondaryTranslation)}
                                                </p>
                                                <div className="w-1 h-4 bg-indigo-500 rounded-full"></div>
                                            </div>
                                            <p className={cn("text-slate-700 dark:text-slate-300", translationStyle(secondaryTranslation).className)} dir={translationStyle(secondaryTranslation).dir}>
                                                {verse.urdu}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Tafsir Panel — lazy loads from nwv-islamic-data */}
                                    {showTafsir && (
                                        <TafsirPanel
                                            surah={verse.surahNumber}
                                            ayah={verse.number}
                                            slug={selectedTafsir}
                                            editionName={TAFSIRS.find((t) => t.slug === selectedTafsir)?.name || ""}
                                        />
                                    )}

                                    {/* Copy & Share Buttons */}
                                    <div className="flex gap-2 pt-4 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => copyVerseToClipboard(verse)}
                                            className="text-xs rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 gap-2"
                                        >
                                            {copiedVerseId === verse.globalNumber ? (
                                                <>
                                                    <Check className="h-4 w-4" />
                                                    Copied
                                                </>
                                            ) : (
                                                <>
                                                    <Copy className="h-4 w-4" />
                                                    Copy
                                                </>
                                            )}
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => shareVerse(verse)}
                                            className="text-xs rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 gap-2"
                                        >
                                            <Share2 className="h-4 w-4" />
                                            Share
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => toggleSimilar(`${verse.surahNumber}:${verse.number}`)}
                                            className="text-xs rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 gap-2"
                                        >
                                            <Sparkles className="h-4 w-4" />
                                            {expandedSimilar.has(`${verse.surahNumber}:${verse.number}`) ? "Hide similar" : "Similar verses"}
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setCompareKey(`${verse.surahNumber}:${verse.number}`)}
                                            className="text-xs rounded-lg text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 gap-2"
                                        >
                                            <Languages className="h-4 w-4" />
                                            Compare all 17
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setActionsVerse({ surah: verse.surahNumber, ayah: verse.number })}
                                            className="text-xs rounded-lg text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/30 gap-2"
                                        >
                                            <Star className="h-4 w-4" />
                                            Note / Hifz
                                        </Button>
                                    </div>

                                    {/* Similar verses panel (lazy-loaded per verse) */}
                                    {expandedSimilar.has(`${verse.surahNumber}:${verse.number}`) && (
                                        <SimilarVersesPanel verseKey={`${verse.surahNumber}:${verse.number}`} />
                                    )}
                                </CardContent>
                            </Card>
                        ))}

                        {/* Chapter info sits after the verses so reading starts first (surah mode only) */}
                        {viewMode === "surah" && currentSurah && (
                            <ChapterInfoPanel surahNumber={currentSurah.number} surahName={currentSurah.englishName} />
                        )}
                    </div>
                )}
            </div>

            {/* Compare translations modal */}
            {compareKey && <CompareTranslationsModal verseKey={compareKey} onClose={() => setCompareKey(null)} />}

            {/* Verse actions modal: note + hifz status */}
            {actionsVerse && (
                <Suspense fallback={null}>
                    <VerseActionsModal
                        surah={actionsVerse.surah}
                        ayah={actionsVerse.ayah}
                        onClose={() => setActionsVerse(null)}
                    />
                </Suspense>
            )}

            {/* Floating Audio Player */}
            <div ref={verseBarRef} className="fixed bottom-0 left-0 right-0 z-50">
                {awayFromRecitation && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-full flex justify-center pb-3">
                        <Button
                            size="sm"
                            onClick={returnToVerse}
                            className="pointer-events-auto h-11 gap-2 rounded-full bg-emerald-600 px-5 text-white shadow-lg hover:bg-emerald-700"
                        >
                            <LocateFixed className="h-4 w-4" aria-hidden="true" />
                            Back to current verse
                        </Button>
                    </div>
                )}
                <div className="border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-2xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/95">
                    <div className="mx-auto max-w-4xl px-3 py-3 md:px-4 md:py-4">
                        <div className="flex items-center justify-between gap-4">
                            {/* Now Playing Info */}
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/30 md:h-12 md:w-12">
                                    <Volume2 className="h-5 w-5 text-white md:h-6 md:w-6" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                        {currentPlayingVerse !== null
                                            ? `Verse ${currentPlayingVerse + 1} of ${verses.length}`
                                            : "Select a verse to play"
                                        }
                                    </p>
                                    <p className="text-xs text-slate-500 truncate">
                                        {getCurrentReciterName()}
                                    </p>
                                </div>
                            </div>

                            {/* Playback Controls */}
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Previous verse" onClick={playPrevious}
                                    disabled={currentPlayingVerse === null || currentPlayingVerse === 0}
                                    className="hidden h-10 w-10 rounded-xl sm:inline-flex"
                                >
                                    <SkipBack className="h-5 w-5" />
                                </Button>

                                <Button
                                    size="icon"
                                    aria-label={isPlaying ? "Pause recitation" : "Play recitation"} onClick={togglePlayPause}
                                    className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/40 transition-all hover:scale-105 hover:from-emerald-600 hover:to-teal-700 hover:shadow-emerald-600/50 md:h-14 md:w-14"
                                >
                                    {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 ml-0.5" />}
                                </Button>

                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Next verse" onClick={playNext}
                                    disabled={currentPlayingVerse === null || currentPlayingVerse >= verses.length - 1}
                                    className="hidden h-10 w-10 rounded-xl sm:inline-flex"
                                >
                                    <SkipForward className="h-5 w-5" />
                                </Button>
                            </div>

                            {/* Auto-play Toggle */}
                            <div className="flex items-center gap-3">
                                <Button
                                    aria-label="Auto-play"
                                    aria-pressed={isContinuousPlay}
                                    variant={isContinuousPlay ? "default" : "outline"}
                                    size="sm"
                                    onClick={() => setIsContinuousPlay(!isContinuousPlay)}
                                    className={`h-10 px-3 rounded-xl gap-1.5 sm:px-4 sm:gap-2 transition-all ${
                                        isContinuousPlay
                                            ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-md'
                                            : 'hover:bg-emerald-50 dark:hover:bg-emerald-900/30'
                                    }`}
                                >
                                    {isContinuousPlay ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                                    <span className="text-xs sm:text-sm">Auto<span className="hidden sm:inline">-play</span></span>
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

        </div>
    );
}
