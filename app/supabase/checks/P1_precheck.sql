-- RAHASYA P1 — READ-ONLY pre-check before migrations 0002 + 0003. Contains SELECTs only. Keep the output.

-- P1a. every CHECK on scans / scan_nutrients (name, columns, definition)
select c.conrelid::regclass as tbl, c.conname,
       array(select a.attname from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any(c.conkey)) as cols,
       pg_get_constraintdef(c.oid) as def
from pg_constraint c
where c.contype = 'c' and c.conrelid in ('public.scans'::regclass, 'public.scan_nutrients'::regclass)
order by 1, 2;
-- expected for the columns we change:
--   scan_nutrients … CHECK ((source = ANY (ARRAY['package_photo'::text, 'user_correction'::text, 'user_entry'::text])))
--   scan_nutrients … CHECK ((extraction_state = ANY (ARRAY[ …6 states… ])))
-- Anything else touching source / extraction_state makes the migration abort (by design).

-- P1b. row counts (compare with P2a)
select (select count(*) from public.scans) as scans, (select count(*) from public.scan_nutrients) as nutrients;  -- 3, 27 on 2026-12-05
select source, extraction_state, count(*) from public.scan_nutrients group by 1, 2 order by 1, 2;

-- P1c. objects that must NOT exist yet
select to_regclass('public.log_entries') as log_entries,
       to_regclass('public.saved_products') as saved_products,
       to_regclass('public.external_product_cache') as external_product_cache;            -- all null
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'scans'
  and column_name in ('barcode','data_source','source_ref','retrieved_at','source_last_modified','category','category_tags');  -- 0 rows
