-- Ask Wali: give a question back when no answer could be written (Dec 14 2026).
-- Safe to run more than once.
--
-- The site calls Supabase with the user's own login, so a plain "refund" function would
-- let anyone hand their own questions back. Instead, each claim gets a one-time receipt
-- that can be refunded once, by its owner, within 15 minutes. functions/api/ask.ts does
-- not pass the receipt to the browser. A user can still call mq_claim_ai_question
-- directly and get a receipt, but refunding it only undoes that same claim, which came
-- with no answer, so it gains nothing.

create table if not exists public.mq_ai_claims (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references auth.users (id) on delete cascade,
    day         date not null,
    created_at  timestamptz not null default now(),
    refunded_at timestamptz
);

create index if not exists mq_ai_claims_user_idx on public.mq_ai_claims (user_id, created_at);

-- Only the two functions below touch this table.
alter table public.mq_ai_claims enable row level security;
revoke all on public.mq_ai_claims from anon, authenticated;

-- Same as 006, plus the receipt (claim_id) and a clear-out of the caller's old receipts.
create or replace function public.mq_claim_ai_question()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    daily_limit constant int := 5;
    uid uuid := auth.uid();
    today date := (now() at time zone 'utc')::date;
    used int;
    claim uuid;
begin
    if uid is null then
        raise exception 'not signed in' using errcode = '28000';
    end if;
    insert into public.mq_ai_usage as u (user_id, day, questions_used)
    values (uid, today, 1)
    on conflict (user_id, day) do update
        set questions_used = u.questions_used + 1
        where u.questions_used < daily_limit
    returning u.questions_used into used;
    if used is null then
        return jsonb_build_object('allowed', false, 'used', daily_limit, 'limit', daily_limit);
    end if;
    delete from public.mq_ai_claims where user_id = uid and created_at < now() - interval '2 days';
    insert into public.mq_ai_claims (user_id, day) values (uid, today) returning id into claim;
    return jsonb_build_object('allowed', true, 'used', used, 'limit', daily_limit, 'claim_id', claim);
end;
$$;

revoke all on function public.mq_claim_ai_question() from public, anon;
grant execute on function public.mq_claim_ai_question() to authenticated;

-- Gives back the question behind one receipt. Returns today's (UTC) count, or null if the
-- receipt is unknown, not the caller's, already used, or older than 15 minutes. A claim made
-- just before midnight is refunded on its own day, and the count returned is still today's.
create or replace function public.mq_refund_ai_question(p_claim uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    daily_limit constant int := 5;
    uid uuid := auth.uid();
    claim_day date;
    used int;
begin
    if uid is null then
        raise exception 'not signed in' using errcode = '28000';
    end if;
    update public.mq_ai_claims
        set refunded_at = now()
        where id = p_claim and user_id = uid and refunded_at is null
          and created_at > now() - interval '15 minutes'
        returning day into claim_day;
    if claim_day is null then
        return null;
    end if;
    update public.mq_ai_usage
        set questions_used = greatest(questions_used - 1, 0)
        where user_id = uid and day = claim_day;
    select u.questions_used into used
        from public.mq_ai_usage u
        where u.user_id = uid and u.day = (now() at time zone 'utc')::date;
    return jsonb_build_object('used', coalesce(used, 0), 'limit', daily_limit);
end;
$$;

revoke all on function public.mq_refund_ai_question(uuid) from public, anon;
grant execute on function public.mq_refund_ai_question(uuid) to authenticated;
