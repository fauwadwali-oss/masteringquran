import { useEffect, useId, useRef, useState } from "react";
import { Volume2, VolumeX, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { arabicSpeech } from "@/lib/arabic-speech";
import { isAndroidApp } from "@/lib/share-file";
import { claimAudioFocus, onAudioFocusLost } from "@/lib/audio-focus";
import { cn } from "@/lib/utils";

// Audio source priority:
//   1. External URL (e.g. Quran.com CDN word audio) — highest quality, real reciter
//   2. Browser SpeechSynthesis with an Arabic voice — fallback for any text
//   3. Error icon if neither works (rare)
// The caller provides Arabic text; if they also provide `audioUrl`, that wins.

interface Props {
    text: string;               // Arabic text (for SpeechSynthesis fallback)
    audioUrl?: string;          // optional pre-recorded URL (Quran.com)
    size?: "sm" | "md" | "lg";
    className?: string;
    rate?: number;              // SpeechSynthesis rate (default 0.7, slower for learning)
    label?: string;             // aria-label; defaults to "Play pronunciation"
}

/**
 * Chromium reports `cancel()` (our own stop, or another word starting) as an
 * "interrupted" or "canceled" error. Those are normal stops, not failures.
 */
export function isNormalSpeechStop(error: string | undefined): boolean {
    return error === "interrupted" || error === "canceled";
}

let cachedArabicVoice: SpeechSynthesisVoice | null | undefined = undefined;

function findArabicVoice(): SpeechSynthesisVoice | null {
    if (cachedArabicVoice !== undefined) return cachedArabicVoice;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        cachedArabicVoice = null;
        return null;
    }
    const voices = window.speechSynthesis.getVoices();
    // Preference order: Saudi > Egyptian > any Arabic
    const preferred =
        voices.find((v) => v.lang === "ar-SA") ||
        voices.find((v) => v.lang === "ar-EG") ||
        voices.find((v) => v.lang.startsWith("ar"));
    cachedArabicVoice = preferred ?? null;
    return cachedArabicVoice;
}

// Voices may load asynchronously; listen once and reset cache.
if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.onvoiceschanged = () => {
        cachedArabicVoice = undefined;
    };
}

export default function ArabicAudioButton({
    text,
    audioUrl,
    size = "md",
    className,
    rate = 0.75,
    label = "Play pronunciation",
}: Props) {
    const [playing, setPlaying] = useState(false);
    const [err, setErr] = useState(false);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

    const spoken = useRef(0);
    const speaking = useRef(false);
    const focusOwner = `pronunciation-${useId()}`;

    useEffect(() => {
        return () => {
            // Stop anything playing on unmount
            if (audioRef.current) {
                audioRef.current.pause();
            }
            if (speaking.current) void arabicSpeech.stop().catch(() => undefined);
            if (utteranceRef.current) {
                window.speechSynthesis.cancel();
            }
        };
    }, []);

    // Stop this word when the reciter player or another word starts.
    useEffect(() => onAudioFocusLost(focusOwner, () => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }
        // Only cancel speech this button started, or we would cut off the new word.
        if (utteranceRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
            utteranceRef.current = null;
            window.speechSynthesis.cancel();
        }
        if (speaking.current) {
            spoken.current++;
            speaking.current = false;
            void arabicSpeech.stop().catch(() => undefined);
        }
        setPlaying(false);
    }), [focusOwner]);

    const stopAll = () => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
        }
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
        if (isAndroidApp()) {
            spoken.current++;
            speaking.current = false;
            void arabicSpeech.stop().catch(() => undefined);
        }
        utteranceRef.current = null;
        setPlaying(false);
    };

    const play = async () => {
        if (playing) {
            stopAll();
            return;
        }
        setErr(false);
        setPlaying(true);
        claimAudioFocus(focusOwner);

        // Try external URL first
        if (audioUrl) {
            try {
                const a = new Audio(audioUrl);
                audioRef.current = a;
                a.onended = () => {
                    if (audioRef.current !== a) return;
                    setPlaying(false);
                    audioRef.current = null;
                };
                a.onerror = () => {
                    if (audioRef.current !== a) return;
                    setPlaying(false);
                    audioRef.current = null;
                    // Fall back to SpeechSynthesis
                    speak();
                };
                await a.play();
                return;
            } catch {
                // Autoplay might fail; fall through to speech synthesis
            }
        }
        speak();
    };

    const speak = () => {
        if (isAndroidApp()) {
            // The Android WebView has no speech, so the phone's own voice reads it.
            const id = ++spoken.current;
            speaking.current = true;
            setPlaying(true);
            arabicSpeech.speak({ text, rate })
                .catch((e: { code?: string }) => {
                    if (id !== spoken.current) return;
                    toast.error(e?.code === "no-voice" ? "Your phone has no Arabic voice. Add one in Settings, under Text-to-speech." : "The pronunciation could not be played.");
                })
                .finally(() => {
                    if (id !== spoken.current) return;
                    speaking.current = false;
                    setPlaying(false);
                });
            return;
        }
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
            setErr(true);
            setPlaying(false);
            return;
        }
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = "ar-SA";
        utt.rate = rate;
        const voice = findArabicVoice();
        if (voice) utt.voice = voice;
        utt.onend = () => {
            if (utteranceRef.current !== utt) return;
            setPlaying(false);
            utteranceRef.current = null;
        };
        utt.onerror = (e: SpeechSynthesisErrorEvent) => {
            // A stale utterance (stopped, or replaced by another word) has nothing to report.
            if (utteranceRef.current !== utt) return;
            utteranceRef.current = null;
            setPlaying(false);
            if (!isNormalSpeechStop(e?.error)) setErr(true);
        };
        utteranceRef.current = utt;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utt);
    };

    const sizeClass =
        size === "sm" ? "h-7 w-7" :
        size === "lg" ? "h-10 w-10" :
        "h-8 w-8";
    const iconSize =
        size === "sm" ? "h-3 w-3" :
        size === "lg" ? "h-5 w-5" :
        "h-4 w-4";

    return (
        <button
            onClick={(e) => {
                e.stopPropagation();
                play();
            }}
            aria-label={label}
            title={err ? "Audio could not be played. Tap to try again." : playing ? "Stop" : label}
            className={cn(
                "inline-flex items-center justify-center rounded-full transition-all",
                playing
                    ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-2 ring-emerald-400/40"
                    : err
                    ? "bg-slate-100 dark:bg-slate-800 text-slate-400"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-400",
                sizeClass,
                className,
            )}
        >
            {err ? (
                <VolumeX className={iconSize} />
            ) : playing ? (
                <Loader2 className={cn(iconSize, "animate-spin")} />
            ) : (
                <Volume2 className={iconSize} />
            )}
        </button>
    );
}
