import { ArrowDownToLine, CircleCheck, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { canDownload, download, downloadId, removeDownloads, useDownloads } from "@/lib/downloads";
import { getSurah } from "@/lib/surah-list";

/** Saves one surah on the phone. Shows its progress; tapping while it downloads stops it. */
export default function SurahDownload({ reciter, surah }: { reciter: string; surah: number }) {
    const item = useDownloads().items.get(downloadId(reciter, surah));
    if (!canDownload) return null;
    const name = getSurah(surah)?.englishName ?? "surah";
    const button = "grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--app-muted)]";
    if (item?.state === "done") {
        return (
            <span role="img" aria-label={`${name} is saved on this phone`} className={button}>
                <CircleCheck className="h-5 w-5 text-[var(--app-accent)]" strokeWidth={1.9} />
            </span>
        );
    }
    if (item?.state === "running" || item?.state === "waiting") {
        const part = item.total ? Math.min(1, item.bytes / item.total) : 0;
        return (
            <button type="button" aria-label={`Stop downloading ${name}, ${item.state === "running" && item.total ? `${Math.round(part * 100)} percent done` : "waiting"}`} onClick={() => void removeDownloads([item.id])} className={button}>
                <span className="relative grid h-7 w-7 place-items-center">
                    <svg viewBox="0 0 28 28" aria-hidden className="absolute inset-0 -rotate-90">
                        <circle cx="14" cy="14" r="12.5" fill="none" stroke="var(--app-line)" strokeWidth="2.5" />
                        <circle cx="14" cy="14" r="12.5" fill="none" stroke="var(--app-accent)" strokeWidth="2.5" pathLength={1} strokeDasharray={`${part} 1`} />
                    </svg>
                    <X aria-hidden className="h-3.5 w-3.5" />
                </span>
            </button>
        );
    }
    const again = item?.state === "failed";
    return (
        <button
            type="button"
            aria-label={again ? `${name} did not download. Try again` : `Download ${name}`}
            onClick={() => {
                download(reciter, [surah]);
                if (!again) toast(`Downloading ${name}`);
            }}
            className={button}
        >
            {again ? <RotateCw className="h-5 w-5 text-[var(--app-accent)]" /> : <ArrowDownToLine className="h-5 w-5" strokeWidth={1.8} />}
        </button>
    );
}
