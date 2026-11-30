-- CompanyGraph: wait time between wrong PINs that doubles with each one.
-- Run this once in Supabase → SQL Editor → New query → Run.
-- (A fresh install doesn't need it: supabase/schema.sql already includes it.)
--
-- The schedule itself (how many free tries, first wait, longest wait) is passed
-- in by the app (lib/server/auth.ts), so changing it later needs no SQL.

drop function if exists public.begin_login_attempt(uuid);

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

revoke execute on function public.begin_login_attempt(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.begin_login_attempt(uuid, integer, integer, integer) to service_role;
