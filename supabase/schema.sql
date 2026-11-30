-- CompanyGraph database schema.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- It is safe to run again; every statement is idempotent.
--
-- Security model: the browser never talks to Supabase. The app's own server
-- (Next.js API routes) uses the service-role key and scopes every query to the
-- signed-in user. Row Level Security is enabled with NO policies, so the
-- public anon key cannot read or write anything.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Users: unique username + hashed 4-digit PIN, with brute-force lockout state.

create table if not exists public.app_users (
  id              uuid primary key default gen_random_uuid(),
  username        text not null check (username ~ '^[A-Za-z0-9_.-]{3,20}$'),
  -- Lower-cased username: makes "Alice" and "alice" the same account name.
  username_key    text not null unique,
  pin_hash        text not null,
  failed_attempts integer not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Companies: one row per tracked company, owned by exactly one user.

create table if not exists public.companies (
  id               uuid primary key,
  user_id          uuid not null references public.app_users(id) on delete cascade,
  name             text not null,
  website          text not null,
  domain           text not null,
  careers_url      text not null default '',
  linkedin_url     text not null default '',
  location         text not null default '',
  industry         text not null default '',
  size             text not null default '',
  contact_name     text not null default '',
  contact_email    text not null default '',
  status           text not null default 'visited'
                   check (status in ('visited','researched','interested','contacted','applied','interviewing','offer','rejected')),
  notes            text not null default '',
  tags             text[] not null default '{}',
  date_added       text not null default '',
  last_visited     text not null default '',
  application_date text not null default '',
  follow_up_date   text not null default '',
  logo_url         text not null default '',
  sample           boolean not null default false,
  updated_at       timestamptz not null default now(),
  -- Soft delete, so other devices learn about deletions when they sync.
  deleted_at       timestamptz
);

-- One live company per domain per user (duplicate prevention).
create unique index if not exists companies_user_domain_live
  on public.companies (user_id, domain) where deleted_at is null;

-- Incremental sync reads "everything that changed since X" per user.
create index if not exists companies_user_updated
  on public.companies (user_id, updated_at);

-- Every insert/update stamps a fresh, distinct timestamp (used as the sync cursor).
create or replace function public.companies_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists companies_touch on public.companies;
create trigger companies_touch
  before insert or update on public.companies
  for each row execute function public.companies_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Lock everything down: no access through Supabase's public API keys.

alter table public.app_users enable row level security;
alter table public.companies enable row level security;
revoke all on public.app_users from anon, authenticated;
revoke all on public.companies from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Login attempts. Every attempt is counted *before* the PIN is checked, inside
-- a row lock, so parallel guesses can't slip past the limit. A correct PIN
-- resets the counter. After each wrong PIN past the free ones, the account
-- waits before the next try, and the wait doubles every time (1, 2, 4, 8 min…
-- up to a maximum). The app passes the schedule in (lib/server/auth.ts).

create or replace function public.begin_login_attempt(
  p_user uuid,
  p_free_attempts integer,
  p_base_seconds integer,
  p_max_seconds integer
)
returns table (allowed boolean, attempts integer, locked_until timestamptz)
language plpgsql as $$
declare
  r public.app_users%rowtype;
  next_attempts integer;
  next_lock timestamptz;
begin
  -- Row lock: parallel guesses are counted one after another, so none slips through.
  select * into r from public.app_users u where u.id = p_user for update;
  if not found then
    return query select false, 0, null::timestamptz;
    return;
  end if;
  -- Still waiting: refuse without counting.
  if r.locked_until is not null and r.locked_until > now() then
    return query select false, r.failed_attempts, r.locked_until;
    return;
  end if;
  -- Count this attempt as wrong up front; a correct PIN resets it right after.
  next_attempts := r.failed_attempts + 1;
  next_lock := case
    when next_attempts > p_free_attempts then
      now() + make_interval(secs => least(
        p_max_seconds::double precision,
        p_base_seconds * power(2, least(next_attempts - p_free_attempts - 1, 40))
      ))
    else null
  end;
  update public.app_users u set failed_attempts = next_attempts, locked_until = next_lock where u.id = p_user;
  return query select true, next_attempts, next_lock;
end $$;

-- ---------------------------------------------------------------------------
-- Bulk insert for imports and sample data: skips duplicate domains (against
-- existing rows and within the batch) and returns the rows it inserted.

create or replace function public.insert_companies(p_user uuid, p_rows jsonb)
returns setof public.companies
language sql as $$
  insert into public.companies as c (
    id, user_id, name, website, domain, careers_url, linkedin_url, location, industry, size,
    contact_name, contact_email, status, notes, tags, date_added, last_visited,
    application_date, follow_up_date, logo_url, sample
  )
  select
    r.id, p_user, r.name, r.website, r.domain, r.careers_url, r.linkedin_url, r.location, r.industry, r.size,
    r.contact_name, r.contact_email, r.status, r.notes, coalesce(r.tags, '{}'), r.date_added, r.last_visited,
    r.application_date, r.follow_up_date, r.logo_url, r.sample
  from jsonb_populate_recordset(null::public.companies, p_rows) as r
  on conflict (user_id, domain) where deleted_at is null do nothing
  returning c.*;
$$;

revoke execute on function public.begin_login_attempt(uuid, integer, integer, integer) from public, anon, authenticated;
revoke execute on function public.insert_companies(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.begin_login_attempt(uuid, integer, integer, integer) to service_role;
grant execute on function public.insert_companies(uuid, jsonb) to service_role;
grant all on public.app_users to service_role;
grant all on public.companies to service_role;
