-- Daily verse delivery hardening (Dec 14 2026). Safe to run more than once.
--
-- 1. Push subscriptions may only point at a known browser push service, and a user can
--    keep at most 5. The daily-delivery worker POSTs to every endpoint in this table, so
--    without this any signed-in user could make it send requests to any https URL, as
--    many times as they had rows.
-- 2. mq_due_email_subscriptions / mq_due_push_subscriptions: the rows that are due now
--    (their delivery hour has come today in their own timezone and nothing was sent
--    today). The worker reads these instead of every subscriber every hour; it is what
--    lets a missed send be caught up later the same day. "Sent today" is last_sent_at,
--    which the worker sets before sending, so no new column is needed.
--
-- RLS is unchanged: users still read and write only their own rows (002 / 006). The
-- triggers below run for every writer, including the service role. The due-row
-- functions are service-role only.

-- ── Push endpoint allowlist ─────────────────────────────────────────────────
-- Keep in step with isAllowedPushEndpoint() in workers/daily-delivery/src/push.ts.
create or replace function public.mq_push_endpoint_allowed(p_endpoint text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
    v_host text;
begin
    if p_endpoint is null or char_length(p_endpoint) > 1024 then
        return false;
    end if;
    -- https only, no user info, default port.
    v_host := substring(lower(p_endpoint) from '^https://([a-z0-9.-]+)(?::443)?(?:/|$)');
    if v_host is null or v_host ~ '(^\.|\.\.|\.$)' then
        return false;
    end if;
    return v_host in (
            'fcm.googleapis.com',                -- Chrome, Chromium Edge, Opera, Brave, Samsung Internet
            'jmt17.google.com',                  -- Chromium's other FCM send host
            'updates.push.services.mozilla.com', -- Firefox
            'web.push.apple.com'                 -- Safari
        )
        or v_host like '%.notify.windows.com'    -- WNS (legacy Edge)
        or v_host like '%.push.apple.com';
end;
$$;

-- Runs on insert and on any change to the endpoint or keys.
create or replace function public.mq_push_subscription_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_count int;
begin
    if not public.mq_push_endpoint_allowed(new.endpoint) then
        raise exception 'This browser''s push service is not supported.'
            using errcode = '22023';
    end if;
    if char_length(new.keys_p256dh) not between 80 and 100 or char_length(new.keys_auth) not between 16 and 44 then
        raise exception 'Invalid push subscription keys.' using errcode = '22023';
    end if;
    new.user_agent := left(new.user_agent, 512);

    if tg_op = 'INSERT' then
        -- One user's inserts run one at a time, so two at once can't both slip under the cap.
        perform pg_advisory_xact_lock(hashtextextended('mq_push_subscriptions:' || new.user_id::text, 0));
        -- Re-enabling a device that is already saved (upsert on user_id, endpoint) is not a new device.
        if exists (select 1 from public.mq_push_subscriptions s where s.user_id = new.user_id and s.endpoint = new.endpoint) then
            return new;
        end if;
        -- Rows the worker switched off are dead endpoints (404/410); clear them so they don't count.
        delete from public.mq_push_subscriptions s where s.user_id = new.user_id and not s.active;
        select count(*) into v_count from public.mq_push_subscriptions s where s.user_id = new.user_id;
        if v_count >= 5 then
            raise exception 'You can turn on push for up to 5 devices. Turn one off first.'
                using errcode = '54000';
        end if;
    end if;
    return new;
end;
$$;

revoke all on function public.mq_push_subscription_guard() from public, anon, authenticated;

drop trigger if exists mq_push_subscription_guard on public.mq_push_subscriptions;
create trigger mq_push_subscription_guard
    before insert or update of endpoint, keys_p256dh, keys_auth, user_agent
    on public.mq_push_subscriptions
    for each row execute function public.mq_push_subscription_guard();

-- Existing rows are left in place (the trigger only checks new writes), but rows that
-- point at an unknown host are switched off: the worker would skip them anyway.
update public.mq_push_subscriptions
set active = false
where active and not public.mq_push_endpoint_allowed(endpoint);

-- ── Who is due now ─────────────────────────────────────────────────────────
-- Rows with a timezone Postgres doesn't know are left out (the worker can't place them
-- either). Keyset paging: pass the last key of the previous page as p_after.
create or replace function public.mq_due_email_subscriptions(p_after uuid default null, p_limit int default 500)
returns setof public.mq_email_subscriptions
language sql
stable
security invoker
set search_path = ''
as $$
    select s.*
    from public.mq_email_subscriptions s
    join pg_catalog.pg_timezone_names tz on tz.name = coalesce(nullif(s.timezone, ''), 'UTC')
    where s.active
      and (p_after is null or s.user_id > p_after)
      and extract(hour from (now() at time zone tz.name))::int >= s.delivery_hour
      and (s.last_sent_at is null
           or (s.last_sent_at at time zone tz.name)::date < (now() at time zone tz.name)::date)
    order by s.user_id
    limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

create or replace function public.mq_due_push_subscriptions(p_after uuid default null, p_limit int default 500)
returns setof public.mq_push_subscriptions
language sql
stable
security invoker
set search_path = ''
as $$
    select s.*
    from public.mq_push_subscriptions s
    join pg_catalog.pg_timezone_names tz on tz.name = coalesce(nullif(s.timezone, ''), 'UTC')
    where s.active
      and (p_after is null or s.id > p_after)
      and extract(hour from (now() at time zone tz.name))::int >= s.delivery_hour
      and (s.last_sent_at is null
           or (s.last_sent_at at time zone tz.name)::date < (now() at time zone tz.name)::date)
    order by s.id
    limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

-- These return other people's addresses: service role (the worker) only.
revoke all on function public.mq_due_email_subscriptions(uuid, int) from public, anon, authenticated;
revoke all on function public.mq_due_push_subscriptions(uuid, int) from public, anon, authenticated;
grant execute on function public.mq_due_email_subscriptions(uuid, int) to service_role;
grant execute on function public.mq_due_push_subscriptions(uuid, int) to service_role;
