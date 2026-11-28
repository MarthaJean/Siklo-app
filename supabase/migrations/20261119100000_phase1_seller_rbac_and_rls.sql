-- Phase 1: Seller RBAC, role-page alignment, and marketplace RLS.
--
-- This migration is intentionally NOT applied by the frontend work. It requires
-- owner approval before running against the hosted project.
--
-- Rollback outline:
--   * take an auth.users role-metadata snapshot before running, because the
--     controlled backfill changes existing accounts;
--   * drop the policies/indexes/functions introduced below;
--   * restore the previous signup trigger from
--     20261118090000_harden_roles_and_user_type.sql;
--   * restore the snapshotted raw_app_meta_data/raw_user_meta_data roles;
--   * remove role_pages rows for role 2 and restore role 3 /mylistings;
--   * delete public.roles id 2 only after role_pages and auth users no longer
--     reference it;
--   * alter listings/messages/transactions/announcements disable row level
--     security and restore the prior broad anon/authenticated grants.
--   Existing marketplace rows are not modified by this migration.

begin;

-- ---------------------------------------------------------------------------
-- 1. Seller role and signup metadata
-- ---------------------------------------------------------------------------

insert into public.roles (id, title)
values (2, 'seller')
on conflict (id) do update set title = excluded.title;

-- Promote accounts explicitly registered as sellers. Authorization still lives
-- in app_metadata; user_metadata.user_type is only the source of the signup
-- preference during this controlled backfill.
update auth.users
set
  raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', 2),
  raw_user_meta_data =
    coalesce(raw_user_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', 2)
where lower(coalesce(raw_user_meta_data->>'user_type', '')) = 'seller'
  and coalesce(raw_app_meta_data->>'role', '3') <> '1';

-- Preserve existing marketplace ownership. Accounts that already own listings
-- need the Seller role to keep managing them once Seller routes/RLS go live.
-- Administrators are excluded.
update auth.users u
set
  raw_app_meta_data =
    coalesce(u.raw_app_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', 2),
  raw_user_meta_data =
    coalesce(u.raw_user_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', 2)
where coalesce(u.raw_app_meta_data->>'role', '3') <> '1'
  and exists (
    select 1
    from public.listings l
    where l.seller_id = u.id
  );

create or replace function public.enforce_public_signup_metadata()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_type text;
  requested_role text;
begin
  requested_type := lower(coalesce(new.raw_user_meta_data->>'user_type', ''));

  if requested_type not in ('buyer', 'seller') then
    requested_type := null;
  end if;

  -- user_metadata is user-writable. Strip client-supplied role/type and write a
  -- server-selected, non-authoritative role hint plus the validated user type.
  new.raw_user_meta_data :=
    (coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'role' - 'user_type') ||
    jsonb_build_object(
      'role',
      case when requested_type = 'seller' then 2 else 3 end
    ) ||
    case
      when requested_type is null then '{}'::jsonb
      else jsonb_build_object('user_type', requested_type)
    end;

  -- app_metadata is not user-writable. Preserve a role set by the admin API;
  -- otherwise derive the authorization role from the validated signup type.
  requested_role := new.raw_app_meta_data->>'role';
  if requested_role is null then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb) ||
      jsonb_build_object(
        'role',
        case when requested_type = 'seller' then 2 else 3 end
      );
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_public_signup_metadata on auth.users;
create trigger enforce_public_signup_metadata
before insert on auth.users
for each row execute function public.enforce_public_signup_metadata();

-- ---------------------------------------------------------------------------
-- 2. Role-page mappings
-- ---------------------------------------------------------------------------

create unique index if not exists role_pages_role_id_pages_key
on public.role_pages (role_id, pages);

-- Buyers must not receive Seller navigation or Seller-only routes.
delete from public.role_pages
where role_id = 3
  and pages in ('/mylistings', '/add-listings');

insert into public.role_pages (role_id, pages)
values
  (3, '/home'),
  (3, '/search'),
  (3, '/cart'),
  (3, '/chat'),
  (3, '/account/settings'),
  (2, '/home'),
  (2, '/search'),
  (2, '/cart'),
  (2, '/chat'),
  (2, '/mylistings'),
  (2, '/add-listings'),
  (2, '/account/settings'),
  (1, '/search'),
  (1, '/cart'),
  (1, '/chat'),
  (1, '/add-listings')
on conflict (role_id, pages) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Role-page visibility for the active seller role
-- ---------------------------------------------------------------------------

drop policy if exists role_pages_public_read_user on public.role_pages;
drop policy if exists role_pages_read_own_role on public.role_pages;
create policy role_pages_read_own_role
on public.role_pages
for select
to authenticated
using (
  role_id = 3
  or role_id::text = (auth.jwt() -> 'app_metadata' ->> 'role')
);

-- ---------------------------------------------------------------------------
-- 4. Marketplace table privileges
-- ---------------------------------------------------------------------------

revoke all on table public.listings from anon, authenticated;
revoke all on table public.messages from anon, authenticated;
revoke all on table public.transactions from anon, authenticated;
revoke all on table public.announcements from anon, authenticated;

grant select on table public.listings to anon, authenticated;
grant insert, delete on table public.listings to authenticated;
grant update (title, type, description, price, quality, status, image_url)
on table public.listings to authenticated;

grant select on table public.announcements to anon, authenticated;
grant insert, delete on table public.announcements to authenticated;
grant update (title, description, image_url, user_id)
on table public.announcements to authenticated;

grant select, insert, delete on table public.messages to authenticated;
grant update (messages) on table public.messages to authenticated;

grant select, insert, delete on table public.transactions to authenticated;
grant update (status, ratings) on table public.transactions to authenticated;

grant usage, select on sequence public.listings_id_seq to authenticated;
grant usage, select on sequence public.messages_id_seq to authenticated;
grant usage, select on sequence public.conversations_id_seq to authenticated;
grant usage, select on sequence public.announcements_id_seq to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Listings RLS
-- ---------------------------------------------------------------------------

alter table public.listings enable row level security;

drop policy if exists listings_public_read_active on public.listings;
create policy listings_public_read_active
on public.listings
for select
to anon, authenticated
using (status = 'active');

drop policy if exists listings_seller_read_own on public.listings;
create policy listings_seller_read_own
on public.listings
for select
to authenticated
using (
  seller_id = auth.uid()
  and (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

drop policy if exists listings_seller_insert_own on public.listings;
create policy listings_seller_insert_own
on public.listings
for insert
to authenticated
with check (
  seller_id = auth.uid()
  and (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

drop policy if exists listings_seller_update_own on public.listings;
create policy listings_seller_update_own
on public.listings
for update
to authenticated
using (
  seller_id = auth.uid()
  and (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
)
with check (
  seller_id = auth.uid()
  and (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

drop policy if exists listings_seller_delete_own on public.listings;
create policy listings_seller_delete_own
on public.listings
for delete
to authenticated
using (
  seller_id = auth.uid()
  and (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

drop policy if exists listings_admin_all on public.listings;
create policy listings_admin_all
on public.listings
for all
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

-- ---------------------------------------------------------------------------
-- 6. Announcements RLS
-- ---------------------------------------------------------------------------

alter table public.announcements enable row level security;

drop policy if exists announcements_public_read on public.announcements;
create policy announcements_public_read
on public.announcements
for select
to anon, authenticated
using (true);

drop policy if exists announcements_admin_all on public.announcements;
create policy announcements_admin_all
on public.announcements
for all
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

-- ---------------------------------------------------------------------------
-- 7. Transactions RLS
-- ---------------------------------------------------------------------------

alter table public.transactions enable row level security;

drop policy if exists transactions_participant_read on public.transactions;
create policy transactions_participant_read
on public.transactions
for select
to authenticated
using (buyer_id = auth.uid() or seller_id = auth.uid());

drop policy if exists transactions_buyer_insert on public.transactions;
create policy transactions_buyer_insert
on public.transactions
for insert
to authenticated
with check (
  buyer_id = auth.uid()
  and (auth.jwt() -> 'app_metadata' ->> 'role') = '3'
  and exists (
    select 1
    from public.listings l
    where l.id = transactions.listing_id
      and l.seller_id = transactions.seller_id
      and l.status = 'active'
  )
);

drop policy if exists transactions_participant_update on public.transactions;
create policy transactions_participant_update
on public.transactions
for update
to authenticated
using (buyer_id = auth.uid() or seller_id = auth.uid())
with check (buyer_id = auth.uid() or seller_id = auth.uid());

drop policy if exists transactions_admin_all on public.transactions;
create policy transactions_admin_all
on public.transactions
for all
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

-- ---------------------------------------------------------------------------
-- 8. Messages RLS
-- ---------------------------------------------------------------------------

alter table public.messages enable row level security;

drop policy if exists messages_participant_read on public.messages;
create policy messages_participant_read
on public.messages
for select
to authenticated
using (
  exists (
    select 1
    from public.transactions t
    where t.id = messages.conversation_id
      and (t.buyer_id = auth.uid() or t.seller_id = auth.uid())
  )
);

drop policy if exists messages_participant_insert on public.messages;
create policy messages_participant_insert
on public.messages
for insert
to authenticated
with check (
  exists (
    select 1
    from public.transactions t
    where t.id = messages.conversation_id
      and (t.buyer_id = auth.uid() or t.seller_id = auth.uid())
  )
);

drop policy if exists messages_participant_update on public.messages;
create policy messages_participant_update
on public.messages
for update
to authenticated
using (
  exists (
    select 1
    from public.transactions t
    where t.id = messages.conversation_id
      and (t.buyer_id = auth.uid() or t.seller_id = auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.transactions t
    where t.id = messages.conversation_id
      and (t.buyer_id = auth.uid() or t.seller_id = auth.uid())
  )
);

drop policy if exists messages_participant_delete on public.messages;
create policy messages_participant_delete
on public.messages
for delete
to authenticated
using (
  exists (
    select 1
    from public.transactions t
    where t.id = messages.conversation_id
      and (t.buyer_id = auth.uid() or t.seller_id = auth.uid())
  )
);

drop policy if exists messages_admin_all on public.messages;
create policy messages_admin_all
on public.messages
for all
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

commit;
