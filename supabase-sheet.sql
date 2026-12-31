-- Optional: lets a Google Sheet be the place where projects, tasks and people are edited.
-- Run after supabase.sql. Then allow the one account whose script sends the Sheet:
--   insert into private.sheet_writers values ('someone@YOUR-COMPANY.mn');
-- Nothing changes for anyone until that script sends the Sheet for the first time.
-- To edit on the site again: stop the script, then  delete from public.docs where path = 'settings/sheet';

create table if not exists private.sheet_writers (email text primary key check (email = lower(email)));
revoke all on private.sheet_writers from public, anon, authenticated;

alter table public.docs drop constraint if exists docs_path_check;
alter table public.docs add constraint docs_path_check
  check (path ~ '^(projects|tasks|people|files|projects/[^/]+/blocks)/[^/]+$' or path = 'settings/sheet');

create or replace function private.sheet_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.docs where path = 'settings/sheet')
$$;
revoke all on function private.sheet_on() from public;
grant execute on function private.sheet_on() to authenticated;

-- Staff read everything. While a Sheet is connected they change only notes and files here
drop policy if exists staff on public.docs;
drop policy if exists staff_read on public.docs;
drop policy if exists staff_add on public.docs;
drop policy if exists staff_change on public.docs;
drop policy if exists staff_remove on public.docs;
create policy staff_read on public.docs for select to authenticated using ((select private.is_staff()));
create policy staff_add on public.docs for insert to authenticated with check ((select private.is_staff())
  and path !~ '^settings/' and (path ~ '^(files|projects/[^/]+/blocks)/' or not (select private.sheet_on())));
create policy staff_change on public.docs for update to authenticated using ((select private.is_staff())
  and path !~ '^settings/' and (path ~ '^(files|projects/[^/]+/blocks)/' or not (select private.sheet_on())));
create policy staff_remove on public.docs for delete to authenticated using ((select private.is_staff())
  and path !~ '^settings/' and (path ~ '^(files|projects/[^/]+/blocks)/' or not (select private.sheet_on())));

-- A new line in a project's history. Lines already there cannot be changed
create or replace function public.add_log(p text, entry jsonb) returns setof public.docs
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'permission denied' using errcode = '42501'; end if;
  if p is null or p !~ '^projects/[^/]+$' or jsonb_typeof(entry) is distinct from 'object' or length(entry::text) > 2000
     or exists (select 1 from jsonb_each(entry) as e(k, x) where jsonb_typeof(x) <> 'object')
  then raise exception 'bad entry' using errcode = '22023'; end if;
  return query update public.docs d
    set data = d.data || jsonb_build_object('log', entry || coalesce(d.data->'log', '{}'))
    where d.path = p returning d.*;
end $$;
revoke all on function public.add_log(text, jsonb) from public, anon;
grant execute on function public.add_log(text, jsonb) to authenticated;

-- Makes projects, tasks and people the same as the Sheet, in one go or not at all.
-- keep: rows with a mistake in the Sheet, left as they are. big: allow many removals. dry: only count.
create or replace function public.sync_sheet(rows jsonb, keep text[], url text, big boolean default false, dry boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  today text := to_char(now() at time zone 'Asia/Ulaanbaatar', 'YYYY-MM-DD');
  gone text[]; n_all int; n_new int; n_change int := 0; n int; r record; s record;
  old jsonb; doc jsonb; steps jsonb; os jsonb; ns jsonb; touched text[]; out jsonb;
begin
  if not private.is_staff() or not exists (
    select 1 from auth.identities i join private.sheet_writers w on w.email = lower(i.identity_data->>'email')
    where i.user_id = (select auth.uid()) and i.provider = 'google')
  then raise exception 'permission denied' using errcode = '42501'; end if;
  keep := coalesce(keep, '{}');
  if jsonb_typeof(rows) is distinct from 'object' or url is null or url !~ '^https://docs\.google\.com/spreadsheets/d/[A-Za-z0-9_-]+'
     or exists (select 1 from jsonb_each(rows) as e(k, x) where k !~ '^(projects|tasks|people)/[A-Za-z0-9_-]{1,64}$' or jsonb_typeof(x) <> 'object')
     or not exists (select 1 from (select jsonb_object_keys(rows) k union all select unnest(keep)) q where k like 'projects/%')
  then raise exception 'bad_rows' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(724001);

  begin
    -- A half-empty Sheet must not empty the site
    select coalesce(array_agg(path), '{}') into gone from public.docs
      where path ~ '^(tasks|people)/' and not rows ? path and path <> all (keep);
    select count(*) into n_all from public.docs where path ~ '^(tasks|people)/';
    if not coalesce(big, false) and cardinality(gone) > greatest(10, n_all / 5) then
      raise exception 'too_many_removed %', cardinality(gone) using errcode = '22023'; end if;

    -- Steps whose tasks changed: that counts as progress
    select coalesce(array_agg(distinct x), '{}') into touched from (
      select (e.x->>'p') || '/' || (e.x->>'s') x from jsonb_each(rows) as e(k, x) left join public.docs d on d.path = e.k
        where e.k like 'tasks/%' and d.data is distinct from e.x
      union all select (data->>'p') || '/' || (data->>'s') from public.docs where path = any (gone) and path like 'tasks/%') q where x is not null;

    for r in select e.k, e.x, d.data from jsonb_each(rows) as e(k, x) left join public.docs d on d.path = e.k where e.k like 'projects/%' loop
      old := coalesce(r.data, '{}'); steps := '{}';
      for s in select k, x from jsonb_each(coalesce(r.x->'steps', '{}')) as e(k, x) loop
        os := old->'steps'->s.k; ns := s.x;
        if ns = 'null' then ns := os; -- a mistake in this step's row
        elsif ns->>'state' = 'doing' then
          ns := ns || jsonb_build_object('since', case when os is null or (os - 'since') is distinct from ns or coalesce(os->>'since', '') = ''
            or (substr(r.k, 10) || '/' || s.k) = any (touched) then today else os->>'since' end);
        elsif ns->>'state' = 'done' then
          ns := ns || jsonb_build_object('since', case when os->>'state' = 'done' then coalesce(os->>'since', '') else today end);
        end if;
        if ns is not null then steps := steps || jsonb_build_object(s.k, ns); end if;
      end loop;
      doc := (r.x - 'log') || jsonb_build_object('steps', steps, 'log', coalesce(old->'log', '{}'));
      -- The history tells the page when a project was finished
      if coalesce((doc->>'finished')::boolean, false) <> coalesce((old->>'finished')::boolean, false) then
        doc := jsonb_set(doc, array['log', 'sheet' || replace(extract(epoch from clock_timestamp())::text, '.', '')],
          jsonb_build_object('d', today, 't', case when (doc->>'finished')::boolean then 'Төсөл дууссан' else 'Төслийг дахин нээсэн' end)); end if;
      if r.data is distinct from doc then
        insert into public.docs (path, data) values (r.k, doc) on conflict (path) do update set data = excluded.data;
        n_change := n_change + 1; end if;
    end loop;

    insert into public.docs as d (path, data) select k, x from jsonb_each(rows) as e(k, x) where k !~ '^projects/'
      on conflict (path) do update set data = excluded.data where d.data is distinct from excluded.data;
    get diagnostics n = row_count; n_change := n_change + n;
    -- A removed task's files stay with its step
    update public.docs set data = data || '{"t": ""}' where path like 'files/%' and 'tasks/' || (data->>'t') = any (gone);
    delete from public.docs where path = any (gone);
    insert into public.docs as d (path, data) values ('settings/sheet', jsonb_build_object('url', url))
      on conflict (path) do update set data = excluded.data where d.data is distinct from excluded.data;
    -- Projects are never removed from here, only reported
    out := jsonb_build_object('changed', n_change, 'removed', cardinality(gone), 'missing', (select coalesce(jsonb_agg(data->>'name'), '[]')
      from public.docs where path ~ '^projects/[^/]+$' and not rows ? path and path <> all (keep)));
    if coalesce(dry, false) then raise exception 'dry run' using errcode = 'DRYRN'; end if;
  exception when sqlstate 'DRYRN' then null; -- undoes everything above
  end;
  return out;
end $$;
revoke all on function public.sync_sheet(jsonb, text[], text, boolean, boolean) from public, anon;
grant execute on function public.sync_sheet(jsonb, text[], text, boolean, boolean) to authenticated;
