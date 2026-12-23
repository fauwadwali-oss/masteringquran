import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { getSurah } from "@/lib/surah-list";
import type { VerseRef } from "@/lib/sittings";

// Same storage as the website's reader: on this device when signed out, in the account when signed in.
const KEY = "quranBookmarks";
interface Saved {
    surahNumber: number;
    verseNumber: number;
    surahName: string;
    timestamp: number;
}
const same = (b: Saved, v: VerseRef) => b.surahNumber === v.surah && b.verseNumber === v.ayah;

function readLocal(): Saved[] {
    try {
        const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}
function writeLocal(list: Saved[]) {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
}

// Account changes run one after another, so a quick save and remove cannot arrive in the wrong order.
let queue: Promise<unknown> = Promise.resolve();
function inOrder(job: () => Promise<void>): Promise<void> {
    const run = queue.then(job);
    queue = run.catch(() => undefined);
    return run;
}

/** Bookmarks, newest first. A bookmark is only dropped from the phone once the account has it. */
export function useAppBookmarks() {
    const { user } = useAuth();
    const userId = user?.id;
    const [list, setList] = useState<Saved[]>(readLocal);

    useEffect(() => {
        if (!userId) {
            setList(readLocal());
            return;
        }
        let active = true;
        void (async () => {
            const { addBookmark, listBookmarks } = await import("@/lib/queries/bookmarks");
            for (const b of readLocal()) {
                try {
                    await addBookmark(userId, b.surahNumber, b.verseNumber, b.surahName);
                    writeLocal(readLocal().filter((x) => !same(x, { surah: b.surahNumber, ayah: b.verseNumber })));
                } catch {
                    /* stays on the phone and is tried again next time */
                }
            }
            const kept = readLocal();
            try {
                const rows = await listBookmarks(userId);
                if (!active) return;
                const remote = rows.map((r) => ({ surahNumber: r.surah, verseNumber: r.ayah, surahName: getSurah(r.surah)?.englishName ?? "", timestamp: Date.parse(r.created_at) }));
                setList([...kept.filter((k) => !remote.some((r) => same(r, { surah: k.surahNumber, ayah: k.verseNumber }))), ...remote]);
            } catch {
                if (active) setList(kept);
            }
        })();
        return () => {
            active = false;
        };
    }, [userId]);

    const isBookmarked = useCallback((v: VerseRef) => list.some((b) => same(b, v)), [list]);

    const toggleBookmark = useCallback(
        async (v: VerseRef) => {
            const before = list;
            const exists = before.some((b) => same(b, v));
            const entry: Saved = { surahNumber: v.surah, verseNumber: v.ayah, surahName: getSurah(v.surah)?.englishName ?? "", timestamp: Date.now() };
            setList(exists ? before.filter((b) => !same(b, v)) : [entry, ...before]);
            try {
                if (!userId) {
                    writeLocal(exists ? readLocal().filter((b) => !same(b, v)) : [entry, ...readLocal()]);
                } else await inOrder(async () => {
                    const { addBookmark, removeBookmark } = await import("@/lib/queries/bookmarks");
                    if (exists) {
                        await removeBookmark(userId, `${v.surah}:${v.ayah}`);
                        writeLocal(readLocal().filter((b) => !same(b, v)));
                    } else {
                        try {
                            await addBookmark(userId, v.surah, v.ayah, entry.surahName);
                        } catch {
                            // No connection: keep it on the phone, and it moves to the account next time.
                            writeLocal([entry, ...readLocal()]);
                        }
                    }
                });
                toast.success(exists ? "Bookmark removed" : "Bookmark saved");
            } catch {
                // Undo only this change; others may have been made since.
                setList((now) => {
                    const rest = now.filter((b) => !same(b, v));
                    return exists ? [before.find((b) => same(b, v)) ?? entry, ...rest] : rest;
                });
                toast.error("Your bookmark could not be changed. Please try again.");
            }
        },
        [list, userId],
    );

    return { bookmarks: list, isBookmarked, toggleBookmark };
}
