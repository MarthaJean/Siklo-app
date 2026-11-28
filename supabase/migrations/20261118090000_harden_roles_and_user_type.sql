-- Harden public registration and authorization metadata.
--
-- Public signup may choose a marketplace user_type (buyer/seller), but it may
-- never choose an authorization role. Authorization roles live in
-- raw_app_meta_data, which is writable only by privileged server-side callers.
-- New public users are forced to the existing "user" role (id 3).

-- Migrate existing users from the legacy user_metadata.role field to the
-- admin-controlled app_metadata.role field. Only the existing admin account is
-- mapped to role 1; every other account is mapped to the public user role.
update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) ||
  jsonb_build_object(
    'role',
    case
      when raw_user_meta_data->>'role' = '1' then 1
      else 3
    end
  )
where raw_app_meta_data->>'role' is null;

create or replace function public.enforce_public_signup_metadata()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_type text;
begin
  requested_type := lower(coalesce(new.raw_user_meta_data->>'user_type', ''));

  if requested_type not in ('buyer', 'seller') then
    requested_type := null;
  end if;

  -- user_metadata is user-writable. Strip any role/user_type supplied by the
  -- client and replace them with the server-controlled public role and a
  -- validated marketplace type.
  new.raw_user_meta_data :=
    (coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'role' - 'user_type') ||
    jsonb_build_object('role', 3) ||
    case
      when requested_type is null then '{}'::jsonb
      else jsonb_build_object('user_type', requested_type)
    end;

  -- app_metadata is not user-writable. Preserve an admin-set role if present;
  -- otherwise force the public user role.
  if new.raw_app_meta_data is null
     or new.raw_app_meta_data->>'role' is null then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb) ||
      jsonb_build_object('role', 3);
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_public_signup_metadata on auth.users;
create trigger enforce_public_signup_metadata
before insert on auth.users
for each row execute function public.enforce_public_signup_metadata();

-- Authorization tables must not be writable by anonymous visitors.
revoke all on table public.roles from anon, authenticated;
grant select on table public.roles to anon, authenticated;
grant insert, update, delete on table public.roles to authenticated;
grant usage, select on sequence public.roles_id_seq to authenticated;

alter table public.roles enable row level security;

drop policy if exists roles_public_read_user on public.roles;
create policy roles_public_read_user
on public.roles
for select
to anon, authenticated
using (title = 'user');

drop policy if exists roles_admin_read_all on public.roles;
create policy roles_admin_read_all
on public.roles
for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

drop policy if exists roles_admin_insert on public.roles;
create policy roles_admin_insert
on public.roles
for insert
to authenticated
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

drop policy if exists roles_admin_update on public.roles;
create policy roles_admin_update
on public.roles
for update
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

drop policy if exists roles_admin_delete on public.roles;
create policy roles_admin_delete
on public.roles
for delete
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

-- Role page mappings are part of authorization too. Public callers may read
-- the standard user mappings; only admins may read everything or mutate them.
revoke all on table public.role_pages from anon, authenticated;
grant select on table public.role_pages to anon, authenticated;
grant insert, update, delete on table public.role_pages to authenticated;
grant usage, select on sequence public.role_pages_id_seq to authenticated;

alter table public.role_pages enable row level security;

drop policy if exists role_pages_public_read_user on public.role_pages;
create policy role_pages_public_read_user
on public.role_pages
for select
to anon, authenticated
using (role_id = 3);

drop policy if exists role_pages_admin_read_all on public.role_pages;
create policy role_pages_admin_read_all
on public.role_pages
for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

drop policy if exists role_pages_admin_insert on public.role_pages;
create policy role_pages_admin_insert
on public.role_pages
for insert
to authenticated
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

drop policy if exists role_pages_admin_update on public.role_pages;
create policy role_pages_admin_update
on public.role_pages
for update
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

drop policy if exists role_pages_admin_delete on public.role_pages;
create policy role_pages_admin_delete
on public.role_pages
for delete
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');
