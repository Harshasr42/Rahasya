-- RAHASYA P2 — READ-ONLY post-check after migrations 0002 + 0003. Contains SELECTs only.

-- P2a. data preserved (same counts as P1b; the 3 existing scans back-filled)
select (select count(*) from public.scans) as scans,
       (select count(*) from public.scans where data_source = 'package_photo') as scans_backfilled,
       (select count(*) from public.scan_nutrients) as nutrients;                        -- 3, 3, 27

-- P2b. exactly ONE allowlist per changed column, with the new value sets
select c.conrelid::regclass as tbl, c.conname, pg_get_constraintdef(c.oid) as def
from pg_constraint c
where c.contype = 'c' and c.conrelid in ('public.scans'::regclass, 'public.scan_nutrients'::regclass)
  and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any(c.conkey)
              and a.attname in ('source','extraction_state','data_source'))
order by 1, 2;
-- expect 3 rows: scan_nutrients_source_check (6 values), scan_nutrients_extraction_state_check (7 values),
--                scans_data_source_check (4 values)

-- P2c. CHECKs on the new columns
select c.conrelid::regclass as tbl, c.conname,
       array(select a.attname from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any(c.conkey)) as cols,
       pg_get_constraintdef(c.oid) as def
from pg_constraint c
where c.contype = 'c' and c.conrelid = 'public.scans'::regclass
  and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any(c.conkey)
              and a.attname in ('barcode','source_ref','category'))
order by 2;
-- expect: barcode ~ '^[0-9]{8,14}$'; char_length(source_ref) <= 300; char_length(category) <= 80

-- P2d. new columns exist with the expected types / nullability
select column_name, data_type, is_nullable, column_default from information_schema.columns
where table_schema = 'public' and table_name = 'scans'
  and column_name in ('barcode','data_source','source_ref','retrieved_at','source_last_modified','category','category_tags')
order by 1;   -- 7 rows; data_source NOT NULL default 'package_photo'; the rest nullable

-- P2e. RLS and policies
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename in ('log_entries','saved_products','external_product_cache');   -- all true
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
where schemaname = 'public' and tablename in ('log_entries','saved_products','external_product_cache')
order by 1, 2;
-- expect own_log {authenticated} ALL — qual AND with_check both contain my_household() AND is_owner
--        own_saved {authenticated} ALL; NO policy on external_product_cache

-- P2f. effective table privileges (includes anything inherited from PUBLIC)
select t.tbl, r.rolname,
       has_table_privilege(r.rolname, t.tbl, 'SELECT') as sel,
       has_table_privilege(r.rolname, t.tbl, 'INSERT') as ins,
       has_table_privilege(r.rolname, t.tbl, 'UPDATE') as upd,
       has_table_privilege(r.rolname, t.tbl, 'DELETE') as del
from (values ('public.external_product_cache'), ('public.saved_products'), ('public.log_entries')) t(tbl)
cross join pg_roles r
where r.rolname in ('anon','authenticated','service_role')
order by 1, 2;
-- expect external_product_cache: anon false×4, authenticated false×4, service_role true×4
--        saved_products, log_entries: anon false×4, authenticated true×4 (RLS limits rows), service_role true×4

-- P2g. raw grants, for the record (PUBLIC must not appear)
select table_name, grantee, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('external_product_cache','saved_products','log_entries')
order by 1, 2, 3;
