// Who is due a daily verse right now. Pure functions so the tests can pin the clock.

/** Hour of day (0-23) in `timezone` at `now`, or null when the timezone is not valid. */
export function localHour(timezone: string, now: Date = new Date()): number | null {
    try {
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone || "UTC", hour: "numeric", hour12: false }).formatToParts(now);
        const h = parseInt(parts.find((p) => p.type === "hour")?.value ?? "", 10);
        return Number.isFinite(h) ? h % 24 : null;
    } catch {
        return null;
    }
}

/** Calendar date (YYYY-MM-DD) in `timezone`, or null when the timezone is not valid. */
export function localDay(timezone: string, at: Date = new Date()): string | null {
    try {
        return new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "UTC" }).format(at);
    } catch {
        return null;
    }
}

export function wasSentToday(lastSentAt: string | null, timezone: string, now: Date = new Date()): boolean {
    if (!lastSentAt) return false;
    const last = new Date(lastSentAt);
    if (Number.isNaN(last.getTime())) return false;
    const today = localDay(timezone, now);
    return today !== null && today === localDay(timezone, last);
}

/**
 * Due = the chosen hour has come today (local time) and nothing was sent yet today.
 * A run that missed someone (Quran.com down, a send failed, the cron skipped an hour)
 * therefore catches them up on the next run the same day. "Sent today" is the
 * `last_sent_at` claim, which is set before sending, so a later run can't send twice.
 */
export function isDue(deliveryHour: number, timezone: string, lastSentAt: string | null, now: Date = new Date()): boolean {
    const h = localHour(timezone, now);
    if (h === null || h < deliveryHour) return false;
    return !wasSentToday(lastSentAt, timezone, now);
}
