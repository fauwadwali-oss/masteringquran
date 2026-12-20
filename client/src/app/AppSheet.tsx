import { useEffect, useRef, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { App as CapacitorApp } from "@capacitor/app";
import { X } from "lucide-react";
import { isNativePlatform } from "@/lib/api";
import { cn } from "@/lib/utils";

interface AppSheetProps {
    open: boolean;
    onClose: () => void;
    title: string;
    children: ReactNode;
    /** Keep a tall sheet, for content that grows (search results, tafsir). */
    tall?: boolean;
}

/** A panel that rises from the bottom. Closes on the dimmed area, the X, or Android's back button. */
export default function AppSheet({ open, onClose, title, children, tall }: AppSheetProps) {
    const close = useRef(onClose);
    close.current = onClose;

    useEffect(() => {
        if (!open || !isNativePlatform()) return;
        // While a sheet is open, back closes it. Removing the listener restores normal back.
        const listener = CapacitorApp.addListener("backButton", () => close.current());
        return () => void listener.then((l) => l.remove());
    }, [open]);

    return (
        <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
                <Dialog.Content
                    aria-describedby={undefined}
                    onOpenAutoFocus={(e) => {
                        // Focus the panel itself, so a search field inside does not open the keyboard.
                        e.preventDefault();
                        (e.currentTarget as HTMLElement | null)?.focus();
                    }}
                    className={cn(
                        // Beside the iPhone Duo's clock and camera column, never under it.
                        "app-sheet fixed bottom-0 left-[env(safe-area-inset-left)] right-[env(safe-area-inset-right)] z-50 mx-auto flex max-h-[88dvh] max-w-xl flex-col rounded-t-[1.75rem] bg-[var(--app-card)] text-[var(--app-ink)] outline-none",
                        tall && "h-[88dvh]",
                    )}
                >
                    <div className="flex items-center gap-2 pb-1 pl-5 pr-2 pt-3">
                        <Dialog.Title className="flex-1 text-[1.35rem] font-medium leading-tight">{title}</Dialog.Title>
                        <Dialog.Close aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full text-[var(--app-muted)]">
                            <X className="h-5 w-5" />
                        </Dialog.Close>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-2">{children}</div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
