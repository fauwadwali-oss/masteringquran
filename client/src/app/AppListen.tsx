import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, BookmarkPlus, ChevronRight, ListMusic, Pause, Play, Plus, Search, SlidersHorizontal, Trash2, Wifi, X } from "lucide-react";
import { toast } from "sonner";
import AppSheet from "@/app/AppSheet";
import SurahDownload from "@/app/SurahDownload";
import { IconButton, TabTitle, primaryButton, quietButton, softButton } from "@/app/parts";
import { ReciterPicker } from "@/components/ReciterPicker";
import { usePlayer } from "@/contexts/PlayerContext";
import { canDownload, download, downloadId, parseDownloadId, removeDownloads, setWifiOnly, sizeText, useDownloads } from "@/lib/downloads";
import {
    LISTEN_MODES, STARTER_PLAYLISTS, TRANSLATION_VOICES, addSurah, createPlaylist, deletePlaylist, moveSurah, removeSurahAt, renamePlaylist, setPlaylistMode, setPlaylistVoice,
    type ListenMode, type Playlist,
} from "@/lib/playlists";
import { reciterName } from "@/lib/reciters";
import { clockText, loadListenPlace } from "@/lib/surah-audio";
import { JUZ, matchesSurah, surahsInJuz } from "@/lib/surah-find";
import { SURAHS, getSurah } from "@/lib/surah-list";
import { cn } from "@/lib/utils";

type Tab = "surahs" | "playlists" | "saved";
const TABS: [Tab, string][] = [["surahs", "Surahs"], ["playlists", "Playlists"], ...(canDownload ? ([["saved", "Downloaded"]] as [Tab, string][]) : [])];
const card = "rounded-[1.4rem] border border-[var(--app-line)] bg-[var(--app-card)]";
const count = (n: number) => `${n} ${n === 1 ? "surah" : "surahs"}`;
const openPlayer = () => window.dispatchEvent(new Event("mq-open-player"));
const names = (surahs: number[]) => {
    const first = surahs.slice(0, 3).map((n) => getSurah(n)?.englishName).join(", ");
    return surahs.length > 3 ? `${first} and ${surahs.length - 3} more` : first;
};

export default function AppListen() {
    const { reciter, setReciter } = usePlayer();
    const [tab, setTab] = useState<Tab>("surahs");
    return (
        <div className="mx-auto max-w-xl px-5 pb-8">
            <TabTitle title="Listen" />
            <ContinueCard />
            <div className="mb-4">
                <ReciterPicker value={reciter} onChange={setReciter} className="h-12" />
            </div>
            <div role="group" aria-label="Show" className="mb-3 flex rounded-2xl bg-[var(--app-soft)] p-1">
                {TABS.map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={cn("min-h-11 flex-1 rounded-xl px-1 text-[0.95rem] font-semibold", tab === id ? "bg-[var(--app-card)] text-[var(--app-ink)] shadow-sm" : "text-[var(--app-muted)]")}>
                        {label}
                    </button>
                ))}
            </div>
            <div>{tab === "surahs" ? <Surahs /> : tab === "playlists" ? <Playlists /> : <Saved />}</div>
        </div>
    );
}

/** Where the listener stopped, when nothing is playing. */
function ContinueCard() {
    const { nowPlaying, resume } = usePlayer();
    const [place, setPlace] = useState(loadListenPlace);
    const idle = nowPlaying === null;
    useEffect(() => {
        if (idle) setPlace(loadListenPlace());
    }, [idle]);
    const surah = place && getSurah(place.surah);
    if (!idle || !place || !surah) return null;
    const part = place.duration ? Math.min(1, place.at / place.duration) : 0;
    return (
        <section aria-label="Continue listening" className={cn(card, "mb-4 flex items-center gap-4 px-5 py-4")}>
            <div className="min-w-0 flex-1">
                <p className="text-[0.9rem] font-semibold text-[var(--app-accent)]">Continue listening</p>
                <h2 className="mt-0.5 text-[1.5rem] font-medium leading-tight">{surah.englishName}</h2>
                <p className="text-[0.92rem] text-[var(--app-muted)]">
                    Verse {place.ayah} of {surah.ayahs}
                    {place.duration - place.at > 60 && ` · ${clockText(place.duration - place.at)} left`}
                </p>
                {part > 0 && <div aria-hidden className="mt-2.5 h-1 overflow-hidden rounded-full bg-[var(--app-soft)]"><div className="h-full bg-[var(--app-accent)]" style={{ width: `${part * 100}%` }} /></div>}
            </div>
            <button type="button" aria-label={`Continue ${surah.englishName}`} onClick={() => resume(place)} className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--app-accent)] text-[var(--app-on-accent)]">
                <Play className="ml-0.5 h-6 w-6 fill-current" />
            </button>
        </section>
    );
}

function Surahs() {
    const { nowPlaying, status, playSurah, reciter } = usePlayer();
    const [query, setQuery] = useState("");
    const late = useDeferredValue(query);
    const found = useMemo(() => SURAHS.filter((s) => matchesSurah(s, late)), [late]);
    const current = nowPlaying && nowPlaying.source !== "verses" ? nowPlaying.surah.number : 0;
    return (
        <>
            <label className="flex h-12 items-center gap-2.5 rounded-full bg-[var(--app-soft)] px-4">
                <Search aria-hidden className="h-5 w-5 shrink-0 text-[var(--app-muted)]" strokeWidth={1.8} />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Surah name or number" aria-label="Find a surah" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--app-muted)]" />
            </label>
            <ul className="mt-2">
                {found.map((s) => (
                    <li key={s.number} className="flex items-center border-b border-[var(--app-line)] last:border-0 [content-visibility:auto] [contain-intrinsic-size:auto_3.9rem]">
                        <button type="button" aria-current={current === s.number || undefined} onClick={() => (current === s.number ? openPlayer() : playSurah(s.number, { goOn: true }))} className="flex min-h-[3.9rem] min-w-0 flex-1 items-center gap-3 py-2 text-left">
                            <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-[0.9rem] font-semibold", current === s.number ? "bg-[var(--app-accent)] text-[var(--app-on-accent)]" : "bg-[var(--app-soft)] text-[var(--app-deep)]")}>
                                {current === s.number && status === "playing" ? <Pause aria-hidden className="h-4 w-4 fill-current" /> : s.number}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[1.05rem] font-medium leading-snug">{s.englishName}</span>
                                <span className="block text-[0.88rem] leading-snug text-[var(--app-muted)]">{s.meaning} · {s.ayahs} verses</span>
                            </span>
                            <span lang="ar" className="font-amiri text-[1.25rem]">{s.arabicName}</span>
                        </button>
                        <SurahDownload reciter={reciter} surah={s.number} />
                    </li>
                ))}
            </ul>
            {found.length === 0 && <p className="py-8 text-center text-[var(--app-muted)]">No surah matches that. Try its number, 1 to 114.</p>}
        </>
    );
}

function Playlists() {
    const { playlists, playlistsReady, setPlaylists, playPlaylist } = usePlayer();
    const [editing, setEditing] = useState<string | null>(null);
    const [name, setName] = useState("");
    const make = (title: string, surahs: number[] = []) => {
        let made: Playlist | undefined;
        setPlaylists((all) => {
            const [next, p] = createPlaylist(all, title, surahs);
            made = p;
            return next;
        });
        return made;
    };
    const line = (key: string, title: string, detail: string, play: () => void, side: ReactNode, empty = false) => (
        <li key={key} className="flex items-center gap-1 border-b border-[var(--app-line)] last:border-0">
            <button type="button" onClick={play} className="flex min-h-[4.2rem] min-w-0 flex-1 items-center gap-3.5 py-2.5 text-left">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--app-mark)] text-[var(--app-deep)]">{empty ? <ListMusic className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}</span>
                <span className="min-w-0 flex-1">
                    <span className="block break-words text-[1.05rem] font-medium leading-snug">{title}</span>
                    <span className="block text-[0.88rem] leading-snug text-[var(--app-muted)]">{detail}</span>
                </span>
            </button>
            {side}
        </li>
    );
    const open = playlists.find((p) => p.id === editing) ?? null;

    return (
        <>
            <h2 className="app-ui mt-2 text-base font-semibold">Yours</h2>
            <ul>
                {playlists.map((p) =>
                    line(p.id, p.name, p.surahs.length ? names(p.surahs) : "No surahs yet", () => (p.surahs.length ? playPlaylist(p) : setEditing(p.id)), <IconButton icon={SlidersHorizontal} label={`Change ${p.name}`} onClick={() => setEditing(p.id)} className="text-[var(--app-muted)]" />, !p.surahs.length),
                )}
            </ul>
            {playlistsReady && playlists.length === 0 && <p className="mt-1 text-[0.95rem] leading-snug text-[var(--app-muted)]">Put surahs together and they play one after another. No account needed.</p>}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    const made = make(name);
                    setName("");
                    if (made) setEditing(made.id);
                }}
                className="mt-3 flex items-center gap-2"
            >
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="New playlist name" aria-label="New playlist name" className="h-12 min-w-0 flex-1 rounded-full border border-[var(--app-line)] bg-transparent px-4" />
                <button type="submit" className={cn(softButton, "min-h-12 px-4")}><Plus className="h-5 w-5" /> Make</button>
            </form>

            <h2 className="app-ui mt-8 text-base font-semibold">Ready to play</h2>
            <ul>
                {STARTER_PLAYLISTS.map((s) =>
                    line(
                        s.key, s.name, s.note,
                        () => playPlaylist({ id: `ready-${s.key}`, name: s.name, surahs: s.surahs, mode: "arabic", voice: "en", createdAt: 0 }),
                        <IconButton icon={BookmarkPlus} label={`Keep ${s.name} in your playlists`} onClick={() => { if (make(s.name, s.surahs)) toast.success(`${s.name} is in your playlists`); }} className="text-[var(--app-muted)]" />,
                    ),
                )}
            </ul>
            <AppSheet open={open !== null} onClose={() => setEditing(null)} title={open?.name ?? "Playlist"} tall>
                {open && <EditPlaylist key={open.id} playlist={open} onClose={() => setEditing(null)} />}
            </AppSheet>
        </>
    );
}

function EditPlaylist({ playlist, onClose }: { playlist: Playlist; onClose: () => void }) {
    const { setPlaylists, playPlaylist, reciter } = usePlayer();
    const { items } = useDownloads();
    const [name, setName] = useState(playlist.name);
    const [query, setQuery] = useState("");
    const [sure, setSure] = useState(false);
    const found = useMemo(() => (query.trim() ? SURAHS.filter((s) => !playlist.surahs.includes(s.number) && matchesSurah(s, query)).slice(0, 8) : []), [query, playlist.surahs]);
    const missing = playlist.surahs.filter((n) => !items.has(downloadId(reciter, n)));
    const rename = () => name.trim() && name !== playlist.name && setPlaylists((all) => renamePlaylist(all, playlist.id, name));
    const field = "mt-1 block h-12 w-full rounded-xl border border-[var(--app-line)] bg-transparent px-3 text-base text-[var(--app-ink)]";

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap gap-2.5">
                <button type="button" disabled={!playlist.surahs.length} onClick={() => { playPlaylist(playlist); onClose(); }} className={cn(primaryButton, "flex-auto")}><Play className="h-5 w-5 fill-current" /> Play</button>
                {canDownload && playlist.mode === "arabic" && missing.length > 0 && (
                    <button type="button" onClick={() => { download(reciter, missing); toast(`Downloading ${count(missing.length)}`); }} className={cn(softButton, "flex-auto")}>Download all</button>
                )}
            </div>

            <div>
                <label className="text-[0.9rem] text-[var(--app-muted)]">
                    Add a surah
                    <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Surah name or number" className={field} />
                </label>
                {found.map((s) => (
                    <button key={s.number} type="button" onClick={() => { setPlaylists((all) => addSurah(all, playlist.id, s.number)); setQuery(""); }} className="flex min-h-12 w-full items-center gap-3 border-b border-[var(--app-line)] text-left">
                        <Plus className="h-5 w-5 text-[var(--app-accent)]" /> {s.number}. {s.englishName}
                    </button>
                ))}
            </div>

            <ol aria-label="Surahs in this playlist">
                {playlist.surahs.map((n, i) => {
                    const title = getSurah(n)?.englishName;
                    return (
                        <li key={`${n}-${i}`} className="flex items-center border-b border-[var(--app-line)] last:border-0">
                            <span className="min-w-0 flex-1 py-2">{title}</span>
                            <IconButton icon={ArrowUp} label={`Move ${title} up`} disabled={i === 0} onClick={() => setPlaylists((all) => moveSurah(all, playlist.id, i, i - 1))} className="text-[var(--app-muted)] disabled:opacity-30" />
                            <IconButton icon={ArrowDown} label={`Move ${title} down`} disabled={i === playlist.surahs.length - 1} onClick={() => setPlaylists((all) => moveSurah(all, playlist.id, i, i + 1))} className="text-[var(--app-muted)] disabled:opacity-30" />
                            <IconButton icon={X} label={`Take out ${title}`} onClick={() => setPlaylists((all) => removeSurahAt(all, playlist.id, i))} className="text-[var(--app-muted)]" />
                        </li>
                    );
                })}
            </ol>

            <label className="block text-[0.9rem] text-[var(--app-muted)]">
                Name
                <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className={field} />
            </label>
            <label className="block text-[0.9rem] text-[var(--app-muted)]">
                What you hear
                <select value={playlist.mode} onChange={(e) => setPlaylists((all) => setPlaylistMode(all, playlist.id, e.target.value as ListenMode))} className={field}>
                    {LISTEN_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
            </label>
            {playlist.mode !== "arabic" && (
                <label className="block text-[0.9rem] text-[var(--app-muted)]">
                    Translation
                    <select value={playlist.voice} onChange={(e) => setPlaylists((all) => setPlaylistVoice(all, playlist.id, e.target.value))} className={field}>
                        {TRANSLATION_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                    </select>
                    <span className="mt-1 block">{TRANSLATION_VOICES.find((v) => v.id === playlist.voice)?.credit}. Needs a connection.</span>
                </label>
            )}

            {sure ? (
                <div className="flex flex-wrap items-center gap-2">
                    <p className="w-full">Delete this playlist?</p>
                    <button type="button" onClick={() => { setPlaylists((all) => deletePlaylist(all, playlist.id)); onClose(); }} className={primaryButton}>Delete</button>
                    <button type="button" onClick={() => setSure(false)} className={quietButton}>Keep it</button>
                </div>
            ) : (
                <button type="button" onClick={() => setSure(true)} className={cn(quietButton, "-ml-3 gap-2 text-[var(--app-muted)]")}><Trash2 className="h-4 w-4" /> Delete playlist</button>
            )}
        </div>
    );
}

// Measured for each reciter from the recitation host.
const WHOLE_QURAN = "Between 1 and 3.5 GB, depending on the reciter";

function Saved() {
    const { reciter, playPlaylist, nowPlaying } = usePlayer();
    const { items, free, wifiOnly } = useDownloads();
    const [juzOpen, setJuzOpen] = useState(false);
    const [whole, setWhole] = useState(false);
    const [removing, setRemoving] = useState<string | null>(null);

    const groups = useMemo(() => {
        const by = new Map<string, { surah: number; id: string; state: string; bytes: number }[]>();
        for (const item of Array.from(items.values())) {
            const parsed = parseDownloadId(item.id);
            if (!parsed) continue;
            by.set(parsed.reciter, [...(by.get(parsed.reciter) ?? []), { surah: parsed.surah, id: item.id, state: item.state, bytes: item.bytes }]);
        }
        by.forEach((list) => list.sort((a, b) => a.surah - b.surah));
        return Array.from(by.entries());
    }, [items]);
    const all = Array.from(items.values());
    const done = all.filter((i) => i.state === "done");
    const open = all.filter((i) => i.state === "running" || i.state === "waiting");
    const used = done.reduce((sum, i) => sum + i.bytes, 0);
    const get = (surahs: number[]) => {
        const left = surahs.filter((n) => items.get(downloadId(reciter, n))?.state !== "done");
        if (!left.length) return toast("Already saved on this phone");
        download(reciter, left);
        toast(`Downloading ${count(left.length)}`);
    };

    return (
        <>
            <div className={cn(card, "px-5 py-4")}>
                <p className="text-[1.15rem] font-medium">{done.length ? `${count(done.length)} on this phone, ${sizeText(used)}` : "Nothing downloaded yet"}</p>
                <p className="mt-0.5 text-[0.92rem] leading-snug text-[var(--app-muted)]">
                    {open.length ? `${count(open.length)} still to come${wifiOnly ? ", on Wi-Fi" : ""}. ` : ""}
                    {free ? `${sizeText(free)} free.` : ""} Downloaded surahs play without a connection.
                </p>
                <button type="button" role="switch" aria-checked={wifiOnly} onClick={() => void setWifiOnly(!wifiOnly)} className="mt-2 flex min-h-12 w-full items-center gap-3 text-left">
                    <Wifi aria-hidden className="h-5 w-5 text-[var(--app-accent)]" strokeWidth={1.8} />
                    <span className="flex-1">Download on Wi-Fi only</span>
                    <span aria-hidden className={cn("flex h-7 w-12 items-center rounded-full p-0.5", wifiOnly ? "justify-end bg-[var(--app-accent)]" : "bg-[var(--app-muted)]")}><span className="h-6 w-6 rounded-full bg-[var(--app-card)]" /></span>
                </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2.5">
                <button type="button" onClick={() => setJuzOpen(true)} className={cn(softButton, "flex-auto")}>Download a juz</button>
                <button type="button" onClick={() => setWhole(true)} className={cn(softButton, "flex-auto")}>The whole Quran</button>
            </div>

            {groups.map(([id, list]) => {
                const ready = list.filter((i) => i.state === "done");
                return (
                    <section key={id} className="mt-7">
                        <div className="flex items-center gap-2">
                            <h2 className="app-ui min-w-0 flex-1 text-base font-semibold">{reciterName(id)}</h2>
                            <button type="button" onClick={() => setRemoving(id)} className={cn(quietButton, "-mr-3")}>Remove all</button>
                        </div>
                        <ul>
                            {list.map((i) => {
                                const s = getSurah(i.surah)!;
                                const playing = nowPlaying?.source !== "verses" && nowPlaying?.surah.number === i.surah && nowPlaying.reciter === id;
                                return (
                                    <li key={i.id} className="flex items-center border-b border-[var(--app-line)] last:border-0">
                                        <button
                                            type="button"
                                            disabled={i.state !== "done" || id !== reciter}
                                            onClick={() => (playing ? openPlayer() : playPlaylist({ id: "saved", name: "Downloaded", surahs: ready.map((r) => r.surah), mode: "arabic", voice: "en", createdAt: 0 }, ready.findIndex((r) => r.id === i.id)))}
                                            className={cn("min-h-[3.4rem] min-w-0 flex-1 py-2 text-left", playing && "text-[var(--app-accent)]")}
                                        >
                                            <span className="block font-medium leading-snug">{s.englishName}</span>
                                            <span className="block text-[0.88rem] text-[var(--app-muted)]">
                                                {i.state === "done" ? sizeText(i.bytes) : i.state === "failed" ? "Did not download" : i.state === "running" ? `Downloading, ${sizeText(i.bytes)}` : "Waiting"}
                                            </span>
                                        </button>
                                        {i.state === "done" ? <IconButton icon={Trash2} label={`Remove ${s.englishName}`} onClick={() => void removeDownloads([i.id])} className="text-[var(--app-muted)]" /> : <SurahDownload reciter={id} surah={i.surah} />}
                                    </li>
                                );
                            })}
                        </ul>
                        {id !== reciter && ready.length > 0 && <p className="mt-2 text-[0.88rem] text-[var(--app-muted)]">Choose this reciter above to play these.</p>}
                    </section>
                );
            })}

            <AppSheet open={juzOpen} onClose={() => setJuzOpen(false)} title="Download a juz" tall>
                <p className="pb-2 text-[0.95rem] text-[var(--app-muted)]">Every surah in the juz is saved whole, recited by {reciterName(reciter)}.</p>
                {JUZ.map((j) => {
                    const surahs = surahsInJuz(j.number);
                    return (
                        <button key={j.number} type="button" onClick={() => { setJuzOpen(false); get(surahs); }} className="flex min-h-[3.6rem] w-full items-center gap-3 border-b border-[var(--app-line)] py-2 text-left last:border-0">
                            <span className="min-w-0 flex-1">
                                <span className="block font-medium">Juz {j.number}</span>
                                <span className="block text-[0.88rem] text-[var(--app-muted)]">{names(surahs)}</span>
                            </span>
                            <ChevronRight className="h-5 w-5 text-[var(--app-muted)]" />
                        </button>
                    );
                })}
            </AppSheet>
            <AppSheet open={whole} onClose={() => setWhole(false)} title="Download the whole Quran">
                <p>All 114 surahs, recited by {reciterName(reciter)}.</p>
                <p className="mt-1 text-[0.95rem] text-[var(--app-muted)]">{WHOLE_QURAN}. {free ? `You have ${sizeText(free)} free. ` : ""}Keep the app open for the first minute or two, then it carries on by itself.</p>
                <button type="button" onClick={() => { setWhole(false); get(SURAHS.map((s) => s.number)); }} className={cn(primaryButton, "mt-4 w-full")}>Download</button>
            </AppSheet>
            <AppSheet open={removing !== null} onClose={() => setRemoving(null)} title="Remove from this phone?">
                <p>{reciterName(removing ?? reciter)}, {count(groups.find(([id]) => id === removing)?.[1].length ?? 0)}. You can download them again at any time.</p>
                <button type="button" onClick={() => { void removeDownloads(groups.find(([id]) => id === removing)?.[1].map((i) => i.id) ?? []); setRemoving(null); }} className={cn(primaryButton, "mt-4 w-full")}>Remove</button>
            </AppSheet>
        </>
    );
}
