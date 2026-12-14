// Mastering Quran — daily verse delivery worker.
//
// Cron: runs every hour at :05 past.
// For each active email / push subscription whose chosen hour has come in the
// subscriber's timezone AND who hasn't received one today, deliver the "verse of
// the day" via Resend (email) or Web Push (VAPID/JWT). Anyone a run misses (API
// down, send failed) is caught up by the next hourly run the same local day.
//
// Secrets (set via `wrangler secret put`):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//   RESEND_API_KEY             (optional — skip email delivery if missing)
//   VAPID_PUBLIC_KEY
//   VAPID_PRIVATE_KEY          (optional — skip push delivery if missing; raw base64url
//                               from `web-push generate-vapid-keys`, or JWK JSON)
//   VAPID_SUBJECT              (e.g. mailto:fauwad@nusratwaliventures.com)

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { encryptPayload, isAllowedPushEndpoint, signVapidJwt } from "./push";
import { isDue, localDay } from "./schedule";

// Verse-of-the-day pool. One verse is sent on its own, so verses that need the one before
// or after them to be understood (for example 107:4) are left out. Cycles through the
// whole pool by day number, so every verse is reached.
const VERSE_POOL: string[] = [
    "1:2","1:5","2:2","2:45","2:152","2:153","2:155",
    "2:177","2:183","2:186","2:195","2:201","2:216","2:255","2:256","2:261","2:286","3:8","3:26","3:31","3:104",
    "3:133","3:139","3:144","3:159","3:186","3:190","3:200","4:1","4:36","4:59","4:69","4:77",
    "4:86","4:100","4:110","4:135","5:2","5:3","5:8","5:32","5:35","5:54","6:17","6:54","6:59","6:73",
    "6:103","6:151","6:162","7:23","7:26","7:55","7:56","7:156","7:180","7:199","8:2","8:24","8:46","8:70",
    "9:51","9:71","9:105","9:128","9:129","10:57","10:62","10:82","10:107","11:6","11:88","11:90","11:112","11:114",
    "11:123","12:53","12:87","12:111","13:11","13:22","13:28","13:29","14:7","14:24","14:27","14:34","14:40","15:9",
    "15:49","15:88","15:99","16:18","16:53","16:90","16:97","16:125","16:128","17:9","17:23","17:24","17:32","17:36",
    "17:70","17:80","17:81","17:82","17:110","18:10","18:28","18:29","18:45","18:46","18:110","19:96","20:2","20:14",
    "20:114","20:130","20:132","21:23","21:35","21:83","21:87","21:107","22:78","23:96","23:115","23:118","24:22","24:31",
    "24:35","24:55","25:30","25:63","25:70","25:74","26:214","27:19","27:62","27:88","28:24","28:56","28:77","28:88",
    "29:2","29:6","29:45","29:64","29:69","30:21","30:30","30:60","31:12","31:13","31:14","31:17","31:18","31:22",
    "32:16","32:17","33:35","33:41","33:56","33:70","33:71","34:13","34:39","35:5","35:15","35:28","36:12","36:36",
    "36:58","36:65","36:82","37:182","38:29","38:35","39:7","39:9","39:10","39:22","39:53","39:66","40:44",
    "40:60","40:65","41:30","41:33","41:34","41:35","41:53","42:11","42:13","42:23","42:25","42:40","43:32","43:67",
    "45:13","46:35","47:7","47:19","48:1","48:10","48:18","48:29","49:10","49:11","49:12","49:13","50:16","50:37",
    "50:39","51:49","51:55","51:56","53:39","53:58","55:13","55:26","55:27","55:60","55:78",
    "56:74","56:79","56:96","57:4","57:16","57:20","57:25","58:11","59:10","59:18","59:21","59:22","59:23",
    "59:24","60:8","60:12","62:10","63:9","64:11","64:14","64:16","65:2","65:3","65:7","66:6",
    "66:8","67:1","67:2","67:3","67:13","67:15","68:4","73:8","73:20","76:1","76:3","76:29","76:30","84:6",
    "87:17","91:9","93:11","94:5","94:6","95:4","96:1","99:7","102:8",
    "108:1","109:6","112:1",
];

const WORKER_URL = "https://mq-daily-delivery.fauwadwali.workers.dev";
const TRANSLATION_ID = 203; // Al-Hilali & Khan, credited in the email footer
const SEND_CONCURRENCY = 8;

// ──────────────────────────────────────────────────────────────────────
interface Env {
    SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
    RESEND_API_KEY?: string;
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    RUN_TOKEN?: string;
}

interface EmailSub {
    user_id: string;
    email: string;
    delivery_hour: number;
    timezone: string;
    active: boolean;
    last_sent_at: string | null;
    last_sent_verse: string | null;
    unsubscribe_token: string;
}

interface PushSub {
    id: string;
    user_id: string;
    endpoint: string;
    keys_p256dh: string;
    keys_auth: string;
    delivery_hour: number;
    timezone: string;
    active: boolean;
    last_sent_at: string | null;
}

interface VerseData {
    verseKey: string;
    arabic: string;
    translation: string;
    surahEnglish: string;
    surahArabic: string;
}

// ──────────────────────────────────────────────────────────────────────
// Main cron entry
// ──────────────────────────────────────────────────────────────────────
export default {
    async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
        ctx.waitUntil(runDelivery(env));
    },
    // /health for monitoring, /unsubscribe for the link and one-click header in each email,
    // and /run for manual testing (needs the RUN_TOKEN secret; off when it is not set).
    async fetch(req: Request, env: Env): Promise<Response> {
        const url = new URL(req.url);
        if (url.pathname === "/health") return new Response("ok");
        if (url.pathname === "/unsubscribe") return handleUnsubscribe(req, url, env);
        if (url.pathname === "/run" && req.method === "POST") {
            if (!env.RUN_TOKEN || !(await sameSecret(req.headers.get("Authorization") ?? "", `Bearer ${env.RUN_TOKEN}`))) return new Response("not found", { status: 404 });
            await runDelivery(env);
            return new Response("done");
        }
        return new Response("not found", { status: 404 });
    },
};

async function sameSecret(a: string, b: string): Promise<boolean> {
    const digest = async (v: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
    const [x, y] = await Promise.all([digest(a), digest(b)]);
    return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function unsubscribePage(body: string, status = 200): Response {
    return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Daily verse email | Mastering Quran</title></head><body style="font-family:system-ui,sans-serif;max-width:480px;margin:64px auto;padding:0 16px;color:#0f172a">${body}</body></html>`,
        { status, headers: { "Content-Type": "text/html; charset=utf-8", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } },
    );
}

// GET only asks (mail scanners follow links); POST unsubscribes.
async function handleUnsubscribe(req: Request, url: URL, env: Env): Promise<Response> {
    const token = url.searchParams.get("t") ?? "";
    if (!UUID.test(token)) return unsubscribePage("<p>This unsubscribe link is not valid.</p>", 400);
    if (req.method === "GET") {
        return unsubscribePage(`<h1>Stop the daily verse email?</h1><form method="post" action="/unsubscribe?t=${token}"><button style="padding:10px 18px;background:#047857;color:#fff;border:0;border-radius:8px;font-size:16px">Unsubscribe</button></form>`);
    }
    if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.from("mq_email_subscriptions").update({ active: false }).eq("unsubscribe_token", token).select("user_id");
    if (error) return unsubscribePage("<p>Something went wrong. Please try again.</p>", 500);
    if (!data || data.length === 0) {
        return unsubscribePage('<p>This unsubscribe link is no longer valid. You can manage the daily email at <a href="https://masteringquran.com/daily">masteringquran.com/daily</a>.</p>', 404);
    }
    return unsubscribePage('<h1>You are unsubscribed.</h1><p>You can turn the email back on at <a href="https://masteringquran.com/daily">masteringquran.com/daily</a>.</p>');
}

async function runDelivery(env: Env) {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });

    // Pick the verse for today (UTC-based for determinism across edge instances).
    const verseKey = VERSE_POOL[Math.floor(Date.now() / 86_400_000) % VERSE_POOL.length];
    let verse: VerseData;
    try {
        verse = await fetchVerseWithRetry(verseKey);
    } catch (e) {
        // Nobody has been claimed yet, so everyone due now is picked up by the next run.
        console.error("Couldn't fetch verse; the next hourly run will catch up", e);
        return;
    }

    // One channel failing must not stop the other.
    try {
        await deliverEmails(env, supabase, verse);
    } catch (e) {
        console.error("Email delivery run failed", e);
    }
    try {
        await deliverPushes(env, supabase, verse);
    } catch (e) {
        console.error("Push delivery run failed", e);
    }
}

async function fetchVerseWithRetry(verseKey: string): Promise<VerseData> {
    const waits = [0, 1_000, 4_000];
    let last: unknown;
    for (const ms of waits) {
        if (ms) await new Promise((r) => setTimeout(r, ms));
        try {
            return await fetchVerse(verseKey);
        } catch (e) {
            last = e;
        }
    }
    throw last;
}

async function fetchVerse(verseKey: string): Promise<VerseData> {
    // 203 = Al-Hilali & Khan (strictly literal with explanatory parentheticals)
    const r = await fetch(
        `https://api.quran.com/api/v4/verses/by_key/${verseKey}?translations=${TRANSLATION_ID}&language=en&fields=text_uthmani`,
    );
    if (!r.ok) throw new Error(`Quran API ${r.status}`);
    const j = (await r.json()) as any;
    const v = j?.verse;
    const translations: any[] = v?.translations ?? [];
    const t = translations.find((x) => x?.resource_id === TRANSLATION_ID) ?? translations[0];
    if (!v?.text_uthmani || !t?.text) throw new Error(`Quran API returned no text for ${verseKey}`);
    const [surah] = verseKey.split(":");
    let surahEnglish = `Surah ${surah}`;
    let surahArabic = "";
    try {
        const cr = await fetch(`https://api.quran.com/api/v4/chapters/${surah}?language=en`);
        if (cr.ok) {
            const cj = (await cr.json()) as any;
            surahEnglish = cj?.chapter?.name_simple ?? surahEnglish;
            surahArabic = cj?.chapter?.name_arabic ?? "";
        }
    } catch { /* the surah name is optional */ }
    const translation = String(t.text)
        .replace(/<sup[^>]*>.*?<\/sup>/g, "")
        .replace(/<[^>]+>/g, "")
        .trim();
    return {
        verseKey: v.verse_key ?? verseKey,
        arabic: v.text_uthmani,
        translation,
        surahEnglish,
        surahArabic,
    };
}

// ──────────────────────────────────────────────────────────────────────
// Loading who is due
// ──────────────────────────────────────────────────────────────────────
const PAGE = 500;

// Rows that are due now. Uses the SQL prefilter from migration 009 (only rows whose
// hour has come and that were not sent today), so the worker no longer reads every
// subscriber every hour. Falls back to every active row if the function is missing.
// The caller still checks isDue() on each row.
async function loadDue<T extends Record<string, any>>(supabase: SupabaseClient, rpc: string, table: string, columns: string, key: keyof T & string): Promise<T[] | null> {
    const rows: T[] = [];
    let after: string | null = null;
    for (;;) {
        const { data, error } = await supabase.rpc(rpc, { p_after: after, p_limit: PAGE });
        if (error) {
            if (rows.length === 0) {
                console.warn(`${rpc} unavailable, scanning every active row`, error.message);
                return loadActive<T>(supabase, table, columns, key);
            }
            console.error("DB error", error);
            return rows;
        }
        const page = (data ?? []) as T[];
        rows.push(...page);
        if (page.length < PAGE) return rows;
        after = String(page[page.length - 1][key]);
    }
}

// Every active row, read with keyset paging (Supabase returns at most 1,000 rows per request).
async function loadActive<T extends Record<string, any>>(supabase: SupabaseClient, table: string, columns: string, key: keyof T & string): Promise<T[] | null> {
    const rows: T[] = [];
    let after: string | null = null;
    for (;;) {
        let q = supabase.from(table).select(columns).eq("active", true).order(key).limit(PAGE);
        if (after !== null) q = q.gt(key, after);
        const { data, error } = await q;
        if (error) {
            console.error("DB error", error);
            return rows.length ? rows : null;
        }
        const page = (data ?? []) as unknown as T[];
        rows.push(...page);
        if (page.length < PAGE) return rows;
        after = String(page[page.length - 1][key]);
    }
}

// Marks the row as sent before sending. Only one of two overlapping runs can win, and a
// row that holds today's claim is not due again today, so catch-up runs can't send twice.
// Returns the claim timestamp, or null when someone else holds the row.
async function claimToday(supabase: SupabaseClient, table: string, key: string, id: string, lastSentAt: string | null): Promise<string | null> {
    const claimedAt = new Date().toISOString();
    const update = supabase.from(table).update({ last_sent_at: claimedAt }).eq(key, id).eq("active", true);
    const { data, error } = await (lastSentAt === null ? update.is("last_sent_at", null) : update.eq("last_sent_at", lastSentAt)).select(key);
    if (error) console.error("claim failed", error);
    return !error && (data ?? []).length === 1 ? claimedAt : null;
}

// Gives the day back after a failed send, so a later run today retries. Only undoes our own claim.
async function releaseClaim(supabase: SupabaseClient, table: string, key: string, id: string, claimedAt: string, previous: string | null) {
    const { error } = await supabase.from(table).update({ last_sent_at: previous }).eq(key, id).eq("last_sent_at", claimedAt);
    if (error) console.error("release failed", error);
}

async function forEachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const item = items[next++];
            try {
                await fn(item);
            } catch (e) {
                console.error("delivery failed", e);
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// ──────────────────────────────────────────────────────────────────────
// Email delivery via Resend
// ──────────────────────────────────────────────────────────────────────
async function deliverEmails(env: Env, supabase: SupabaseClient, verse: VerseData) {
    const apiKey = env.RESEND_API_KEY;
    if (!apiKey) {
        console.log("RESEND_API_KEY not set — skipping email");
        return;
    }

    const subs = await loadDue<EmailSub>(supabase, "mq_due_email_subscriptions", "mq_email_subscriptions", "user_id, email, delivery_hour, timezone, active, last_sent_at, last_sent_verse, unsubscribe_token", "user_id");
    if (!subs) return;
    const now = new Date();

    await forEachLimited(subs, SEND_CONCURRENCY, async (sub) => {
        if (!isDue(sub.delivery_hour, sub.timezone, sub.last_sent_at, now)) return;
        const claimedAt = await claimToday(supabase, "mq_email_subscriptions", "user_id", sub.user_id, sub.last_sent_at);
        if (!claimedAt) return;

        let ok = false;
        try {
            // Same key all day: a retry after a lost response can't send a second copy.
            const day = localDay(sub.timezone) ?? claimedAt.slice(0, 10);
            ok = await sendVerseEmail(apiKey, sub.email, verse, `daily-verse/${sub.user_id}/${day}`, `${WORKER_URL}/unsubscribe?t=${sub.unsubscribe_token}`);
        } catch (e) {
            console.error(`Email delivery failed for user ${sub.user_id}`, e);
        } finally {
            if (ok) await supabase.from("mq_email_subscriptions").update({ last_sent_verse: verse.verseKey }).eq("user_id", sub.user_id);
            else await releaseClaim(supabase, "mq_email_subscriptions", "user_id", sub.user_id, claimedAt, sub.last_sent_at);
        }
    });
}

async function sendVerseEmail(apiKey: string, to: string, verse: VerseData, idempotencyKey: string, unsubscribeUrl: string): Promise<boolean> {
    const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Idempotency-Key": idempotencyKey,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from: "Mastering Quran <verses@masteringquran.com>",
            to: [to],
            subject: `Quran ${verse.verseKey} — a verse for today`,
            html: renderEmailHtml(verse, unsubscribeUrl),
            text: renderEmailText(verse, unsubscribeUrl),
            headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        }),
    });
    if (!r.ok) {
        console.error("Resend error", r.status, await r.text());
        return false;
    }
    return true;
}

function renderEmailText(v: VerseData, unsubscribeUrl: string): string {
    return [
        `Today's verse: Quran ${v.verseKey}${v.surahEnglish ? ` (${v.surahEnglish})` : ""}`,
        "",
        v.arabic,
        "",
        `"${v.translation}"`,
        "",
        `Open in the Quran reader: https://masteringquran.com/quran?verse=${encodeURIComponent(v.verseKey)}`,
        "",
        "Translation: Al-Hilali & Khan, Noble Qur'an.",
        "Manage preferences: https://masteringquran.com/daily",
        `Unsubscribe: ${unsubscribeUrl}`,
    ].join("\n");
}

function renderEmailHtml(v: VerseData, unsubscribeUrl: string): string {
    return `
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 0; background: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; }
  .wrap { max-width: 560px; margin: 0 auto; padding: 40px 20px; }
  .card { background: #fff; border-radius: 20px; padding: 36px 28px; box-shadow: 0 10px 40px rgba(4, 120, 87, 0.08); border: 1px solid rgba(4, 120, 87, 0.15); }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
  .brand img { width: 36px; height: auto; }
  .brand span { font-weight: 700; color: #047857; font-size: 14px; letter-spacing: 0.5px; }
  .ref { color: #64748b; font-size: 12px; text-transform: uppercase; letter-spacing: 2px; }
  .translation { font-size: 17px; line-height: 1.7; color: #334155; font-style: italic; margin: 0 0 24px; }
  .surah { color: #047857; font-weight: 600; font-size: 14px; }
  .cta { display: inline-block; margin-top: 20px; padding: 10px 18px; background: #047857; color: #fff !important; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; }
  .foot { color: #94a3b8; font-size: 11px; text-align: center; margin-top: 24px; line-height: 1.6; }
  .foot a { color: #64748b; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="brand">
        <img src="https://masteringquran.com/MQ_shield_logo.png" alt="" />
        <span>Mastering Quran</span>
      </div>
      <p class="ref">Today's verse · ${escapeHtml(v.verseKey)}</p>
      <p dir="rtl" lang="ar" style="font-family:'Amiri','Scheherazade New',serif;font-size:30px;line-height:1.9;color:#0f172a;direction:rtl;text-align:right;unicode-bidi:embed;margin:24px 0 16px;">${escapeHtml(v.arabic)}</p>
      <p class="translation">&ldquo;${escapeHtml(v.translation)}&rdquo;</p>
      <p class="surah">${escapeHtml(v.surahEnglish)}${v.surahArabic ? ` · <span dir="rtl" lang="ar">${escapeHtml(v.surahArabic)}</span>` : ""}</p>
      <a class="cta" href="https://masteringquran.com/quran?verse=${encodeURIComponent(v.verseKey)}">Open in Quran reader →</a>
    </div>
    <p class="foot">
      Translation: Al-Hilali &amp; Khan, <em>Noble Qur'an</em>.<br/>
      You're receiving this because you subscribed at
      <a href="https://masteringquran.com/daily">masteringquran.com/daily</a>.
      <a href="https://masteringquran.com/daily">Manage preferences</a> or
      <a href="${unsubscribeUrl}">unsubscribe</a>.
    </p>
  </div>
</body>
</html>`;
}

// ──────────────────────────────────────────────────────────────────────
// Web Push delivery (VAPID)
// ──────────────────────────────────────────────────────────────────────
async function deliverPushes(env: Env, supabase: SupabaseClient, verse: VerseData) {
    const { VAPID_PRIVATE_KEY: privateKey, VAPID_PUBLIC_KEY: publicKey, VAPID_SUBJECT: subject } = env;
    if (!privateKey || !publicKey || !subject) {
        console.log("VAPID keys not set — skipping push");
        return;
    }
    // Check the key once, before claiming anyone, so a bad secret can't eat today's sends.
    try {
        await signVapidJwt({ aud: "https://fcm.googleapis.com", exp: Math.floor(Date.now() / 1000) + 60, sub: subject }, privateKey, publicKey);
    } catch (e) {
        console.error("VAPID key could not be used — skipping push", e);
        return;
    }

    const subs = await loadDue<PushSub>(supabase, "mq_due_push_subscriptions", "mq_push_subscriptions", "id, user_id, endpoint, keys_p256dh, keys_auth, delivery_hour, timezone, active, last_sent_at", "id");
    if (!subs) return;
    const now = new Date();

    const payload = JSON.stringify({
        title: `Quran ${verse.verseKey}`,
        body: truncate(verse.translation, 140),
        url: `/quran?verse=${encodeURIComponent(verse.verseKey)}`,
    });

    await forEachLimited(subs, SEND_CONCURRENCY, async (sub) => {
        if (!isDue(sub.delivery_hour, sub.timezone, sub.last_sent_at, now)) return;
        if (!isAllowedPushEndpoint(sub.endpoint)) {
            console.warn(`Skipping push sub ${sub.id}: endpoint is not a known push service`);
            return;
        }
        const claimedAt = await claimToday(supabase, "mq_push_subscriptions", "id", sub.id, sub.last_sent_at);
        if (!claimedAt) return;

        let result: PushResult = "failed";
        try {
            result = await sendWebPush(sub.endpoint, sub.keys_p256dh, sub.keys_auth, payload, publicKey, privateKey, subject);
        } catch (e) {
            console.error(`Push delivery failed for sub ${sub.id}`, e);
        }
        if (result === "gone") await supabase.from("mq_push_subscriptions").update({ active: false }).eq("id", sub.id);
        else if (result === "failed") await releaseClaim(supabase, "mq_push_subscriptions", "id", sub.id, claimedAt, sub.last_sent_at);
        // "sent" and "unknown" keep today's claim.
    });
}

// sent = 201/202; gone = 404/410, the endpoint is dead; failed = the push service said no,
// so a later run may retry; unknown = the request may have reached it, so don't retry.
type PushResult = "sent" | "gone" | "failed" | "unknown";

async function sendWebPush(
    endpoint: string,
    p256dh: string,
    auth: string,
    payload: string,
    vapidPublicKey: string,
    vapidPrivateKey: string,
    vapidSubject: string,
): Promise<PushResult> {
    const url = new URL(endpoint);
    const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
    const jwt = await signVapidJwt({ aud: url.origin, exp, sub: vapidSubject }, vapidPrivateKey, vapidPublicKey);
    const encrypted = await encryptPayload(payload, p256dh, auth);

    let r: Response;
    try {
        r = await fetch(endpoint, {
            method: "POST",
            redirect: "manual",
            headers: {
                Authorization: `vapid t=${jwt}, k=${vapidPublicKey.trim()}`,
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                TTL: "86400",
                Urgency: "normal",
            },
            body: encrypted,
        });
    } catch (e) {
        console.error("Push request error", e);
        return "unknown";
    }
    if (r.status === 201 || r.status === 202) return "sent";
    if (r.status === 404 || r.status === 410) return "gone";
    const text = await r.text().catch(() => "");
    console.error(`Push error ${r.status}: ${text.slice(0, 300)}`);
    return "failed";
}

// ──────────────────────────────────────────────────────────────────────
// Utility helpers
// ──────────────────────────────────────────────────────────────────────
function truncate(s: string, n: number): string {
    return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…";
}

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
