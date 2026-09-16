-- 0004_has_password — whether the signed-in account has a password (ADR-007 follow-up).
--
-- Settings offers `Change password` to an account that has one and `Set password` to an account
-- made by link, code or Google that does not. The session cannot tell the two apart: whether a
-- password exists lives only in `auth.users.encrypted_password`, which no client may read, and
-- signing in by link carries no trace of a password set some other time.
--
-- So this answers one boolean, about the caller alone (`auth.uid()`), and never the hash. GoTrue
-- stores an empty string for an account with no password; `coalesce` covers a null as well.
--
-- security definer, because the caller cannot see `auth.users` — with the search path pinned to
-- nothing and every name schema-qualified, so a caller's own objects cannot shadow what it reads.
-- Execution is revoked from public and anon: signed out there is no account to ask about.
--
-- Additive. Signed off by all three developers (the owner, 2026-09-16).

create function public.has_password()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(encrypted_password, '') <> ''
    from auth.users
   where id = auth.uid()
$$;

revoke execute on function public.has_password() from public, anon;
grant execute on function public.has_password() to authenticated;
