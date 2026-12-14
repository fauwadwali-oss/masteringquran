# Mastering Quran — Daily Delivery Worker

Cloudflare Worker that runs **every hour** and sends the daily verse to
every active email / push subscriber whose chosen hour has come in their local
timezone and who hasn't had today's verse yet.

## How it works

1. Cron trigger fires at `5 * * * *` (every hour at :05 past).
2. Worker picks today's verse from a curated pool (`VERSE_POOL`), indexed by
   UTC day number modulo the pool size, so everyone gets the same verse on the
   same UTC day. Quran.com is tried 3 times; if it is still down, nobody is
   marked sent and the next hourly run tries again.
3. Fetches Arabic + English from [Quran.com API v4](https://api.quran.com) (translation 131 = Mustafa Khattab).
4. Reads the rows that are due via `mq_due_email_subscriptions()` and
   `mq_due_push_subscriptions()` (migration 009) with the Supabase **service
   role** key: `delivery_hour` has come today in the subscriber's timezone AND
   nothing was sent today. A failed send is retried by the next run the same
   local day (catch-up). Without migration 009 it falls back to reading every
   active row.
5. Delivers:
   - **Email** via Resend (beautiful HTML template with shield logo and deep
     link to the verse in the reader).
   - **Web Push** via VAPID (encrypted payload per RFC 8291, aes128gcm), only
     to known push services (FCM, Mozilla, Apple, WNS). Migration 009 enforces
     the same allowlist and a limit of 5 devices per user.

## One-time setup

### 1. Deploy the worker

```bash
cd workers/daily-delivery
npm install
npx wrangler deploy
```

### 2. Set secrets

```bash
# Supabase (required for both channels)
npx wrangler secret put SUPABASE_URL
#   → https://hlhtvstvblvdixygchil.supabase.co
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
#   → from Supabase dashboard → Project Settings → API → service_role key

# Email delivery (optional — skip if you don't want email yet)
npx wrangler secret put RESEND_API_KEY
#   → from https://resend.com/api-keys

# Push delivery (optional — skip if you don't want push yet)
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
#   → e.g. mailto:fauwad@nusratwaliventures.com
```

### 3. Generate VAPID keys

```bash
npx web-push generate-vapid-keys --json
```

You get something like:
```json
{
  "publicKey": "BCQL...",
  "privateKey": "uYu..."
}
```

- `VAPID_PUBLIC_KEY` → the `publicKey` value above.
- `VAPID_PRIVATE_KEY` → the `privateKey` value above, as is. A JWK JSON string
  (`{"kty":"EC","crv":"P-256","d":"…","x":"…","y":"…"}`) also works, as long as
  it belongs to `VAPID_PUBLIC_KEY`.

The worker checks once per run that the two keys belong together. If they don't,
it logs `VAPID key could not be used` and skips push for that run without using
up anyone's daily send.

Also set `VITE_VAPID_PUBLIC_KEY` in the main Pages build environment so the
frontend can subscribe users with the same public key.

### 4. Verify the schema is in place

Run `supabase/migrations/002_phase5_6_schema.sql`, then `006_ai_limit_account_email.sql`, then `009_daily_delivery_hardening.sql`, in the Supabase SQL editor. Run 009 before deploying this version of the worker.

## Manual testing

```bash
# One-off run (needs the RUN_TOKEN secret; the route is off when it is not set)
curl -X POST -H "Authorization: Bearer $RUN_TOKEN" https://mq-daily-delivery.<your-subdomain>.workers.dev/run

# Check the worker is alive
curl https://mq-daily-delivery.<your-subdomain>.workers.dev/health

# Tail logs
npx wrangler tail
```

## Operational notes

- Idempotent: before sending, the worker claims the row by setting
  `last_sent_at` (compare-and-swap on the old value). A row sent today in the
  subscriber's timezone is not due again, so a double-firing cron or a catch-up
  run won't double-deliver. A failed send gives the claim back so a later run
  retries; emails also carry a per-user, per-day Resend `Idempotency-Key`.
- Permanent push errors (404 / 410 Gone) automatically flip the subscription
  to `active = false`.
- Email errors don't deactivate the row. The send is retried on each later
  hourly run that day, so a bad address can be tried up to ~23 times a day.
- Sends run 8 at a time.

## Costs at a glance

| Subscribers | Emails/month | Resend cost   | Worker cost |
|------------:|-------------:|--------------:|------------:|
|         100 |        3,000 | free (3k tier)| free        |
|       1,000 |       30,000 | $20           | free        |
|      10,000 |      300,000 | $80           | ~free       |
