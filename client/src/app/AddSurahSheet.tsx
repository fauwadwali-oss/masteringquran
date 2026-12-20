import { useState } from "react";
import { Check, ListMusic, Plus } from "lucide-react";
import { toast } from "sonner";
import AppSheet from "@/app/AppSheet";
import { usePlayer } from "@/contexts/PlayerContext";
import { addSurah, createPlaylist } from "@/lib/playlists";
import { getSurah } from "@/lib/surah-list";

const row = "flex min-h-[3.25rem] w-full items-center gap-3.5 border-b border-[var(--app-line)] py-2 text-left last:border-0";

/** Puts a surah in one of the listener's playlists, or a new one. */
export default function AddSurahSheet({ open, onClose, surah }: { open: boolean; onClose: () => void; surah: number }) {
    const { playlists, setPlaylists } = usePlayer();
    const [name, setName] = useState("");
    const title = getSurah(surah)?.englishName ?? "";
    const done = (list: string) => {
        toast.success(`Added ${title} to ${list}`);
        setName("");
        onClose();
    };
    return (
        <AppSheet open={open} onClose={onClose} title={`Add ${title}`}>
            {playlists.map((p) => {
                const has = p.surahs.includes(surah);
                return (
                    <button key={p.id} type="button" disabled={has} onClick={() => { setPlaylists((all) => addSurah(all, p.id, surah)); done(p.name); }} className={row}>
                        {has ? <Check className="h-5 w-5 text-[var(--app-accent)]" /> : <ListMusic className="h-5 w-5 text-[var(--app-accent)]" strokeWidth={1.8} />}
                        <span className="min-w-0 flex-1">
                            <span className="block break-words">{p.name}</span>
                            <span className="block text-[0.88rem] text-[var(--app-muted)]">{has ? "Already in this playlist" : `${p.surahs.length} ${p.surahs.length === 1 ? "surah" : "surahs"}`}</span>
                        </span>
                    </button>
                );
            })}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    let made = "";
                    setPlaylists((all) => {
                        const [next, p] = createPlaylist(all, name || title, [surah]);
                        made = p.name;
                        return next;
                    });
                    done(made || name || title);
                }}
                className="flex items-center gap-2 pt-4"
            >
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="New playlist name" aria-label="New playlist name" className="h-12 min-w-0 flex-1 rounded-full border border-[var(--app-line)] bg-transparent px-4" />
                <button type="submit" className="flex min-h-12 items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-5 font-semibold text-[var(--app-on-accent)]"><Plus className="h-5 w-5" /> Make</button>
            </form>
        </AppSheet>
    );
}
