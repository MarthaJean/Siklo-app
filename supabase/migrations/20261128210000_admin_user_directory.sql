-- Phase 8: a narrow, read-only directory for trusted Administrators.
-- Install separately after review; do not replay the production migration ledger.
begin;

create or replace function public.admin_user_directory()
returns table (
  id uuid,
  email text,
  username text,
  full_name text,
  phone text,
  role_id integer,
  registered_at timestamptz,
  email_verified boolean,
  suspended boolean
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from auth.users caller
    where caller.id = auth.uid()
      and caller.raw_app_meta_data ->> 'role' = '1'
      and (caller.banned_until is null or caller.banned_until <= now())
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
    select u.id, u.email::text,
      nullif(trim(u.raw_user_meta_data ->> 'username'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'phone'), ''),
      case when u.raw_app_meta_data ->> 'role' in ('1', '2', '3')
        then (u.raw_app_meta_data ->> 'role')::integer else null end,
      u.created_at, u.email_confirmed_at is not null,
      u.banned_until is not null and u.banned_until > now()
    from auth.users u
    order by u.created_at desc, u.id;
end;
$$;

revoke all on function public.admin_user_directory() from public, anon;
grant execute on function public.admin_user_directory() to authenticated;

commit;
