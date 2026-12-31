-- Run once in Supabase: SQL Editor. Replace YOUR-COMPANY.mn first.
-- Only people signed in with a verified Google account at that domain can read or change anything.

create schema if not exists private;

-- Looks at what Google said about the account, which the user cannot edit
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.identities i
    where i.user_id = (select auth.uid()) and i.provider = 'google'
      and lower(i.identity_data->>'email') like '%@YOUR-COMPANY.mn'
      and (i.identity_data->>'email_verified') = 'true'
  )
$$;
revoke all on function private.is_staff() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_staff() to authenticated;

-- The page asks this after sign-in, to say plainly when an account has no access
create or replace function public.may_use() returns boolean
language sql stable set search_path = '' as $$ select private.is_staff() $$;
revoke all on function public.may_use() from public, anon;
grant execute on function public.may_use() to authenticated;

-- One row per project, task, person, file or note line
create sequence if not exists public.docs_v;
create table if not exists public.docs (
  path text primary key check (path ~ '^(projects|tasks|people|files|projects/[^/]+/blocks)/[^/]+$'),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  v bigint not null default 0
);

-- Every change gets a higher number, so an older copy never replaces a newer one
create or replace function private.next_v() returns trigger
language plpgsql security definer set search_path = '' as $$
begin new.v := nextval('public.docs_v'); return new; end $$;
create or replace trigger docs_next_v before insert or update on public.docs
  for each row execute function private.next_v();

alter table public.docs enable row level security;
revoke all on public.docs from anon, authenticated;
revoke all on sequence public.docs_v from anon, authenticated;
grant select, insert, update, delete on public.docs to authenticated;
drop policy if exists staff on public.docs;
create policy staff on public.docs for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

-- Changes only the fields sent, so two people can edit one project at the same time
create or replace function public.merge_json(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then
    a || coalesce((select jsonb_object_agg(k, case when jsonb_typeof(x) = 'object' then public.merge_json(coalesce(a->k, '{}'), x) else x end)
                   from jsonb_each(b) as e(k, x)), '{}')
  else b end
$$;
create or replace function public.merge_doc(p text, patch jsonb) returns setof public.docs
language sql set search_path = '' as $$
  update public.docs set data = public.merge_json(data, patch) where path = p returning *
$$;
revoke all on function public.merge_json(jsonb, jsonb), public.merge_doc(text, jsonb) from public, anon;
grant execute on function public.merge_json(jsonb, jsonb), public.merge_doc(text, jsonb) to authenticated;

-- Live updates on other people's screens
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs')
  then alter publication supabase_realtime add table public.docs; end if;
end $$;

-- Attached files: private, 32 MB each
insert into storage.buckets (id, name, public, file_size_limit) values ('files', 'files', false, 33554432)
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists "timeline staff files" on storage.objects;
create policy "timeline staff files" on storage.objects for all to authenticated
  using (bucket_id = 'files' and (select private.is_staff()))
  with check (bucket_id = 'files' and (select private.is_staff()));
