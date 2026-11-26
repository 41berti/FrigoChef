# Supabase recipe setup for PR #32

On 26 November 2026, read-only inspection of the FrigoChef project found 14 recipes in `public.recetat`, including all eight base recipes. Its four recorded migrations predate the ownership migration. The table has RLS enabled and an `id text` primary key, but it lacks `pronari_id`. All three recipe policies apply to `anon`, while the app inserts `pronari_id: user.id` using the signed-in session. Both the missing column and the missing authenticated INSERT policy block creation. The missing authenticated SELECT policy also explains why a signed-in recipe list can be empty.

The Expo client reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`. The Desktop clone points at the FrigoChef project with a publishable key. The Add route requires a session, and `shtoReceten()` verifies the user with Supabase Auth before writing. The form sends a trimmed title, an integer duration from 1 to 600, 1–20 lowercased and deduplicated ingredient names, and up to 30 ordered instruction lines. Empty instruction lists are allowed. Ingredients and instructions are already `text[]` columns. List and detail reads query Supabase, and ingredient matching runs in the app using the known Albanian and English catalog names. The app renders saved titles and instructions in the author's language. [Recipe data access](../projekti-im/src/data/recetat.ts) · [Recipe form](../projekti-im/src/components/FormaRecete.tsx) · [Ingredient matching](../projekti-im/src/data/perputhja.ts)

## 1. Inspect the live schema and policies

Open the FrigoChef project in **Supabase Dashboard → SQL Editor**. Run this read-only query first. Expect the existing table, `recetat_pkey`, RLS enabled, 14 recipes and eight base IDs. Before the migration, expect no `pronari_id` and the three policies `lexim publik`, `shtim publik` and `fshirje publike` scoped to `anon`. The client roles currently have broad grants. If the table, columns or policies have changed since this inspection, share the diagnostic result before applying the migration.

```sql
select jsonb_build_object(
  'columns', (
    select jsonb_agg(to_jsonb(c) order by ordinal_position)
    from (
      select ordinal_position, column_name, udt_name, is_nullable, column_default
      from information_schema.columns
      where table_schema = 'public' and table_name = 'recetat'
    ) c
  ),
  'constraints', (
    select jsonb_object_agg(conname, pg_get_constraintdef(oid))
    from pg_constraint where conrelid = 'public.recetat'::regclass
  ),
  'indexes', (
    select jsonb_object_agg(indexname, indexdef)
    from pg_indexes where schemaname = 'public' and tablename = 'recetat'
  ),
  'rls_enabled', (
    select relrowsecurity from pg_class where oid = 'public.recetat'::regclass
  ),
  'policies', (
    select jsonb_agg(to_jsonb(p) order by policyname)
    from pg_policies p where schemaname = 'public' and tablename = 'recetat'
  ),
  'table_grants', (
    select jsonb_object_agg(grantee, privileges)
    from (
      select grantee, array_agg(privilege_type order by privilege_type) as privileges
      from information_schema.table_privileges
      where table_schema = 'public' and table_name = 'recetat'
      group by grantee
    ) g
  ),
  'recipes', (
    select jsonb_build_object(
      'total', count(*),
      'base', count(*) filter (where id in ('1','2','3','4','5','6','7','8')),
      'with_photos', count(foto_url),
      'without_ingredients', count(*) filter (where cardinality(perberesit) = 0),
      'without_steps', count(*) filter (where cardinality(hapat) = 0)
    )
    from public.recetat
  ),
  'storage_buckets', (select count(*) from storage.buckets)
) as recipe_setup;
```

## 2–5. Apply the ownership migration

Copy the **entire** linked SQL file into a new SQL Editor query and run it once. Steps 2–5 share one transaction, so a SQL error rolls the changes back. The file is safely repeatable against the inspected structure after successful execution. The older scripts in `projekti-im/supabase/` describe the historical setup. [Copy-paste migration](../projekti-im/supabase/migrations/20261117171520_recipe_ownership_auth.sql)

2. **Column.** Add nullable `pronari_id uuid`, then set its default to `auth.uid()` for future inserts. The 14 older recipes keep null owners, since their creators cannot be established from the database.
3. **Keys and index.** Keep the existing text primary key and its generated UUID-as-text default. Add the owner foreign key to `auth.users(id)` and index the owner column. If an account is removed, the foreign key leaves the recipe public with a null owner.
4. **RLS.** Both API roles can read recipes, and the recipe response includes the owner UUID for rows with owners. Account emails remain in Supabase Auth. Authenticated users can insert recipes only with their own Supabase user ID and within the form's limits. They can delete only their own recipes outside base IDs 1–8. Legacy recipes remain visible and client roles cannot delete them.
5. **Data API.** Give guests SELECT. Give signed-in users SELECT, INSERT for the five columns the app sends, and DELETE subject to ownership. Revoke the broad default grants, including TRUNCATE and UPDATE. The branch has no recipe edit flow. The migration requests a PostgREST schema-cache refresh at commit. In the Dashboard's Data API settings, confirm the API is enabled and `public` is exposed. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api) · [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [PostgREST schema cache](https://docs.postgrest.org/en/stable/references/schema_cache.html#schema-cache-reloading-with-notify)

## 6. Confirm the current image setup

This step requires no changes. `foto_url` is nullable and all 14 current recipes have a null URL. The app shows `VendiIFotos`, a placeholder, and has no upload or image URL form field. The inspection found zero Storage buckets. Leave this setup in place. [Image placeholder](../projekti-im/src/components/VendiIFotos.tsx)

## 7. Verify the database configuration

Run this read-only query after applying the migration. Expect 14 recipes, 14 unowned and eight unowned base recipes if the catalog is unchanged. The owner should be nullable UUID with an `auth.uid()` default. The result should show the owner foreign key and index, three policies, and `client_grants_ok = true` for both roles. The `can_insert_columns` field should be true only for `authenticated`, and it checks all five app columns.

```sql
with role_access as (
  select role_name,
    has_schema_privilege(role_name, 'public', 'USAGE') as schema_usage,
    has_table_privilege(role_name, 'public.recetat', 'SELECT') as can_read,
    has_table_privilege(role_name, 'public.recetat', 'DELETE') as can_delete,
    has_any_column_privilege(role_name, 'public.recetat', 'INSERT') as any_insert,
    has_column_privilege(role_name, 'public.recetat', 'titulli', 'INSERT')
      and has_column_privilege(role_name, 'public.recetat', 'koha_minuta', 'INSERT')
      and has_column_privilege(role_name, 'public.recetat', 'perberesit', 'INSERT')
      and has_column_privilege(role_name, 'public.recetat', 'hapat', 'INSERT')
      and has_column_privilege(role_name, 'public.recetat', 'pronari_id', 'INSERT')
      as can_insert_columns,
    has_column_privilege(role_name, 'public.recetat', 'id', 'INSERT')
      or has_column_privilege(role_name, 'public.recetat', 'krijuar_me', 'INSERT')
      or has_column_privilege(role_name, 'public.recetat', 'foto_url', 'INSERT')
      or has_any_column_privilege(role_name, 'public.recetat', 'UPDATE,REFERENCES')
      or has_table_privilege(role_name, 'public.recetat', 'TRUNCATE,TRIGGER,MAINTAIN')
      as has_extra_privileges
  from (values ('anon'::text), ('authenticated'::text)) r(role_name)
)
select
  (select relrowsecurity from pg_class where oid = 'public.recetat'::regclass) as rls_enabled,
  (select jsonb_build_object('type', udt_name, 'nullable', is_nullable, 'default', column_default)
   from information_schema.columns
   where table_schema = 'public' and table_name = 'recetat' and column_name = 'pronari_id')
    as owner_column,
  (select jsonb_object_agg(conname, pg_get_constraintdef(oid))
   from pg_constraint where conrelid = 'public.recetat'::regclass) as keys,
  (select indexdef from pg_indexes
   where schemaname = 'public' and tablename = 'recetat' and indexname = 'recetat_pronari_id_idx')
    as owner_index,
  (select jsonb_agg(to_jsonb(p) order by policyname)
   from pg_policies p where schemaname = 'public' and tablename = 'recetat') as policies,
  (select jsonb_agg(to_jsonb(a) || jsonb_build_object('client_grants_ok',
    schema_usage and can_read and not has_extra_privileges
    and any_insert = (role_name = 'authenticated')
    and can_insert_columns = (role_name = 'authenticated')
    and can_delete = (role_name = 'authenticated')) order by role_name)
   from role_access a) as client_access,
  count(*) as recipe_count,
  count(*) filter (where pronari_id is null) as unowned_count,
  count(*) filter (where pronari_id is null and id in ('1','2','3','4','5','6','7','8'))
    as unowned_base_count
from public.recetat;
```

Send the step 7 result, or the full SQL error if a step fails. Catalog checks establish the schema and intended permissions. API requests and the Expo UI checks below establish the live behavior.

The preview query ran against the live catalog. The migration ran twice on disposable PostgreSQL 19 using the repository's historical SQL and fixture rows. The verification query passed for both roles. Local database checks covered preserved content and row counts, public reads, authenticated creation, generated metadata, forged ownership, owner-only deletion, denied updates and preservation after account removal. The live project runs PostgreSQL 17 and still awaits the Dashboard migration and API tests.

## Live verification after approval for test writes

Use two dedicated development accounts with confirmed email, or an authorized development project. Codex can run the same client operations with an ordinary user session through an authorized test environment. Keep test-account credentials and tokens out of the app, chat logs and Git. For Expo, use only the project URL and its publishable key in `projekti-im/.env`. Submit the five recipes below from the app with account A and record their IDs. Recipe creation publishes them immediately in the target project, so use the approved target.

1. Confirm the five IDs through the authenticated Data API and open them in Recipes. Compare titles, minutes, ingredient arrays and ordered instructions with the inputs. Confirm each row's owner is A.
2. From the fridge, use the matching chips below. Switch between Shqip and English and verify the same recipe IDs match, the labels change, and titles and instruction text stay in the original language. Fully restart the app and verify the same IDs and settings are still present. Sign out and confirm guest browsing and details.
3. Sign in as B. Confirm B can read A's recipe and sees no delete button. Use the Data API against a new test recipe to check that B's DELETE affects zero rows and that UPDATE is denied for both users. Verify the original row still exists. Check that an INSERT claiming the other user's ID is denied, and that a visitor's write is denied. Verify owner DELETE only on an additional disposable recipe if deletion of that test row is explicitly authorized.
4. Record app platform, recipe IDs, account roles, and observed output. Live creation, display, restart and cross-account checks are pending user execution of the migration and approval for test writes.

## Five test recipes

Difficulty is a test note. The app stores minutes and has no difficulty field. Enter ingredients as comma-separated names and put each instruction on its own line. The recipe names and instructions intentionally mix author languages across cases.

### 1. Tomato and white cheese toast · 12 minutes · Easy

**Ingredients** — tomatoes, white cheese, garlic, bread, olive oil  
**Match** — tomatoes / domate and white cheese / djathë i bardhë

1. Toast the bread in a dry skillet until crisp on both sides.
2. Rub the warm toast with a cut garlic clove and drizzle it with olive oil.
3. Add sliced tomatoes and crumbled white cheese. Serve warm.

### 2. Sallatë me kastravec, kos dhe limon · 15 minutes · Easy

**Ingredients** — kastravec, kos, limon, hudhër, kopër  
**Match** — kastravec / cucumber and kos / yogurt

1. Prisni kastravecin në feta dhe thajeni me letër kuzhine.
2. Përzieni kosin me hudhrën e grirë, koprën dhe lëngun e limonit.
3. Shtoni kastravecin dhe lëreni sallatën në frigorifer për pesë minuta.

### 3. One-pan chicken and pea rice · 40 minutes · Medium

**Ingredients** — chicken, rice, peas, carrots, onions, lemon  
**Match** — chicken / mish pule and peas / bizele

1. Brown bite-size chicken pieces in a deep skillet. Set the chicken aside.
2. Soften chopped onions and carrots, then stir in the rice and water.
3. Return the chicken and simmer with the lid on until the rice is tender and the chicken is cooked through.
4. Stir in the peas for the final few minutes and finish with lemon juice.

### 4. Petulla me kungull të njomë dhe gjizë · 35 minutes · Medium

**Ingredients** — kungull i njomë, gjizë, vezë, miell, qepë, vaj  
**Match** — kungull i njomë / zucchini and vezë / eggs

1. Grijeni kungullin e njomë dhe shtrydheni mirë.
2. Përziejeni me gjizën, qepën e grirë dhe vezën. Shtoni miell derisa masa të lidhet.
3. Hidhni nga një lugë në tigan me vaj dhe skuqini nga të dyja anët.
4. Lërini të kullojnë mbi letër kuzhine dhe shërbejini të ngrohta.

### 5. Roasted pepper and white cheese hand pies · 95 minutes · Challenging

**Ingredients** — peppers, white cheese, flour, butter, eggs, onions  
**Match** — peppers / speca and flour / miell

1. Rub cold butter into the flour, then add cold water a spoonful at a time to form a dough. Chill for 25 minutes.
2. Roast the peppers until soft, then chop them. Sauté the onions until golden and cool both vegetables.
3. Mix the cooled filling with crumbled white cheese. Roll the dough, cut circles, fill them and crimp the edges.
4. Brush the pies with beaten egg and bake at 200°C until golden, about 25 minutes.
