-- Issue #22 / PR #32. Run as one transaction in the FrigoChef SQL Editor.
-- This migrates the existing recipe table. It does not write recipe records.
begin;

set local lock_timeout = '5s';
set local search_path = pg_catalog, public;
lock table public.recetat in access exclusive mode;

-- 2. Existing rows keep a null owner. Only future inserts get a default.
alter table public.recetat add column if not exists pronari_id uuid;
alter table public.recetat alter column pronari_id set default auth.uid();

-- 3. Keep the existing text primary key and add the owner foreign key and index.
do $$
declare
  owner_fk record;
begin
  select pg_get_constraintdef(oid) as definition, convalidated as validated
    into owner_fk
  from pg_constraint
  where conrelid = 'public.recetat'::regclass
    and conname = 'recetat_pronari_id_fkey';

  if not found then
    alter table public.recetat
      add constraint recetat_pronari_id_fkey
      foreign key (pronari_id) references auth.users(id) on delete set null;
  elsif owner_fk.definition <> 'FOREIGN KEY (pronari_id) REFERENCES auth.users(id) ON DELETE SET NULL'
    or not owner_fk.validated then
    raise exception 'Unexpected recetat_pronari_id_fkey definition. Inspect it before retrying.';
  end if;
end
$$;

create index if not exists recetat_pronari_id_idx on public.recetat (pronari_id);

-- 4. Apply the recipe policies. Stop if the table has an unreviewed policy.
do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'recetat'
      and policyname not in (
        'lexim publik', 'shtim publik', 'fshirje publike',
        'shtim nga pronari', 'fshirje nga pronari'
      )
  ) then
    raise exception 'Unexpected policy on public.recetat. Inspect it before retrying.';
  end if;
end
$$;

alter table public.recetat enable row level security;
drop policy if exists "shtim publik" on public.recetat;
drop policy if exists "fshirje publike" on public.recetat;
drop policy if exists "lexim publik" on public.recetat;
drop policy if exists "shtim nga pronari" on public.recetat;
drop policy if exists "fshirje nga pronari" on public.recetat;

create policy "lexim publik" on public.recetat
  for select to anon, authenticated
  using (true);

create policy "shtim nga pronari" on public.recetat
  for insert to authenticated
  with check (
    (select auth.uid()) = pronari_id
    and id not in ('1', '2', '3', '4', '5', '6', '7', '8')
    and char_length(btrim(titulli)) >= 1
    and char_length(titulli) <= 100
    and koha_minuta between 1 and 600
    and cardinality(perberesit) between 1 and 20
    and cardinality(hapat) <= 30
  );

create policy "fshirje nga pronari" on public.recetat
  for delete to authenticated
  using (
    (select auth.uid()) = pronari_id
    and id not in ('1', '2', '3', '4', '5', '6', '7', '8')
  );

-- 5. Clear existing table and column grants for client roles before granting access.
grant usage on schema public to anon, authenticated;
revoke all privileges on table public.recetat from public, anon, authenticated;
revoke all privileges (id, titulli, koha_minuta, krijuar_me, perberesit, hapat, foto_url, pronari_id)
  on table public.recetat from public, anon, authenticated;
grant select on table public.recetat to anon, authenticated;
grant insert (titulli, koha_minuta, perberesit, hapat, pronari_id)
  on table public.recetat to authenticated;
grant delete on table public.recetat to authenticated;

-- Refresh PostgREST's schema cache after the new column is committed.
notify pgrst, 'reload schema';

commit;
