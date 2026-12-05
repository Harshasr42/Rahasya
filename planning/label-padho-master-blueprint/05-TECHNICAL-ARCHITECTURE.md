# 05 — Technical Architecture

> **Owner:** Pipe (infrastructure, DB, security) and Brain (contracts, engine). Backup: each other.
> **Status:** Planned. The SQL and TypeScript here are **planning specifications, not product code**. They are written into the app only after T0.
> **Use it for:** the stack, system diagram, database, API contracts and extraction pipeline.
> **Depends on:** 03 (data model), 06 (security), 07 (tests).
> **Last updated:** 2026-12-05.

## 1. Stack (kept from PROJECT.md; changes justified)

| Layer | Choice | Why / change |
|---|---|---|
| App | Next.js (App Router) + TypeScript + Tailwind on Vercel | Kept. HTTPS gives camera access. |
| DB / Auth | Supabase Postgres + **anonymous sign-in** + RLS | Kept. Anonymous sign-in replaces "no login, stored on device" so RLS can protect data. |
| Bot protection | Cloudflare Turnstile (Supabase CAPTCHA integration + our own server `siteverify` on `/api/extract`) | **Added.** Supabase recommends CAPTCHA for anonymous sign-ins. |
| Extraction | Claude vision through the Anthropic API, using structured (tool) output | Kept. Default model `claude-sonnet-5-5`. At T+1 compare it against `claude-haiku-5-5` on 3 holdout photos, then **freeze** the choice (doc 07 §4). |
| Maths | `decimal.js` + pure TS module | **Added** for exact arithmetic. |
| Validation | Zod | Kept. |
| Tests | Vitest + fast-check | **Added.** |
| Speech (P1) | Sarvam Bulbul (`kn-IN`), pre-cached; Web Speech fallback | Moved to P1. |
| Barcode (P1) | BarcodeDetector / `@zxing/browser` + OFF API v3.x | Moved to P1. |
| WhatsApp | wa.me link (P1); Twilio bot (P2) | **Demoted.** Not the core problem; the rulebook's Connectivity theme isn't ours. |
| Background jobs | None in P0/P1 | No durable work in P0. P2 Twilio would need a durable queue (e.g. a Supabase table + cron) rather than relying on `after()` alone. |

No microservices, queues or extra infrastructure are used in P0.

## 2. System overview

```mermaid
flowchart LR
  U[Phone browser] -->|photo| Q{Client image-quality check<br/>QUALITY_V1}
  Q -- fail --> R[Retake message]
  Q -- pass, resized JPEG, EXIF stripped --> X[/api/extract<br/>auth + Turnstile + quota + upload validation/]
  X -->|image| C[(Claude vision<br/>structured output)]
  C -->|image_quality + fields| X
  X -- unreadable --> R
  X -- fields + states --> S1[Screen 1: Scan & Confirm]
  S1 -->|confirmed values| E[nutrition/engine.ts<br/>decimal, formula F1]
  E --> S2[Screen 2: Understand Your Family]
  S2 --> T[Trust expander + How was this calculated?]
  S2 --> A[alternatives.ts<br/>eligibility + comparison]
  A --> DB[(Supabase Postgres<br/>RLS)]
  A --> S3[Screen 3: Choose Better]
  S3 -->|save| L[/api/list/]
  L --> DB
  S1 --> RC[Rahasya Connect<br/>client-side summary]
  RC -->|user opens| F[[FSSAI Food Safety Connect<br/>official portal]]
```

**The photo is never stored.** It goes from the browser to our route to Anthropic (processed under Anthropic's API terms: inputs and outputs are deleted from Anthropic's backend within 30 days, with exceptions; no training on API data by default. Source: Anthropic Privacy Center, read 2026-12-05), and is then discarded.

## 3. Database (planning SQL)

```mermaid
erDiagram
  households ||--o{ profiles : has
  profiles ||--o{ consents : grants
  profiles ||--o{ user_targets : sets
  households ||--o{ scans : owns
  scans ||--o{ scan_nutrients : contains
  households ||--o{ list_items : saves
  catalogue_products ||--o{ catalogue_nutrients : has
  catalogue_products ||--o{ list_items : referenced
  households ||--o{ log_entries : "P1"
```

```sql
-- households: one per anonymous auth user (P0)
create table households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  ai_used int not null default 0,
  ai_limit int not null default 30,          -- per household per day (tunable)
  ai_window_start date not null default current_date,
  created_at timestamptz default now()
);

create table profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  display_name text not null check (char_length(display_name) <= 40),
  is_owner boolean not null default false,
  is_illustrative boolean not null default false,   -- demo personas, labelled in UI
  created_at timestamptz default now()
);

create table consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  scope text not null check (scope in ('family_lens','share','log')),
  status text not null check (status in ('granted','withdrawn')),
  method text not null default 'self_attested_shared_device',
  granted_at timestamptz, withdrawn_at timestamptz,
  unique (profile_id, scope)
);

create table user_targets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  nutrient_id text not null, value numeric not null check (value > 0),
  unit text not null check (unit in ('g','mg','kcal')),
  time_basis text not null check (time_basis in ('per_day')),
  origin text not null check (origin in ('user_target','user_reported_professional_target'))
);

create table scans (            -- the extracted product, no image
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  product_name text, brand text, variant text, net_qty numeric, net_unit text,
  serving_qty numeric, serving_unit text, pieces_per_serving numeric,
  model_id text, prompt_version text, quality_version text,
  created_at timestamptz default now()
);

create table scan_nutrients (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references scans(id) on delete cascade,
  nutrient_id text not null, printed_name text,
  declared_value numeric, declared_unit text, basis text,
  source text not null, extraction_state text not null,
  unavailable_reason text,
  check (declared_value is not null or unavailable_reason is not null)
);

create table catalogue_products (    -- public read, write only via service role (seed script)
  id uuid primary key default gen_random_uuid(),
  name text not null, brand text not null, variant text not null,
  net_qty numeric not null, net_unit text not null, barcode text,
  category text not null, serving_qty numeric, serving_unit text,
  ingredients text not null, allergens_declared text,   -- null = not available
  fssai_licence text, evidence_status text not null,
  transcriber_a text not null, transcriber_b text not null,
  reconciliation_notes text, last_verified_at date not null,
  recall_status text not null default 'not_checked_by_app'
);
create table catalogue_nutrients (like scan_nutrients including all);  -- adapted with product_id FK

create table list_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  catalogue_product_id uuid references catalogue_products(id),
  note text check (char_length(note) <= 200),
  created_at timestamptz default now()
);

create table rate_limits (key text, window_start timestamptz, hits int, primary key (key, window_start));

-- RLS (pattern repeated for every household-scoped table)
alter table households enable row level security;
create policy own_household on households for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table profiles enable row level security;
create policy own_profiles on profiles for all to authenticated
  using (household_id in (select id from households where owner_id = auth.uid()))
  with check (household_id in (select id from households where owner_id = auth.uid()));
-- same for consents/user_targets (via profiles), scans, scan_nutrients (via scans), list_items, log_entries

alter table catalogue_products enable row level security;
create policy catalogue_read on catalogue_products for select to anon, authenticated using (true);
-- no insert/update/delete policy => only the service role (server-side seed) can write

-- atomic AI quota
create function use_ai_quota(h uuid) returns boolean language sql security definer as $$
  update households set
    ai_used = case when ai_window_start < current_date then 1 else ai_used + 1 end,
    ai_window_start = current_date
  where id = h and owner_id = auth.uid()
    and (ai_window_start < current_date or ai_used < ai_limit)
  returning true;
$$;
```

**Indexes:** `profiles(household_id)`, `scans(household_id, created_at desc)`, `scan_nutrients(scan_id)`, `list_items(household_id)`, `catalogue_products(category)`, `catalogue_nutrients(product_id, nutrient_id)`.

**Cleanup:** a daily SQL job (Supabase cron; P1) runs `delete from auth.users where is_anonymous and created_at < now() - interval '30 days'`. Cascades remove household data.

**Service-role key:** used only in the seed script and server-only code. RLS does **not** protect service-role queries, so every server route using it must do its own ownership checks (doc 06).

## 4. Shared types
Defined in doc 03 §3 (`NutrientRecord`, `Basis`, `ExtractionState`, `UnavailableReason`, `Source`) and doc 03 §5.1 (`Portion`). `EvidenceStatus` is a union of the exact doc 03 §2 statuses.

## 5. API contracts

Every route has these properties:
- Zod-validated input; JSON bodies ≤ 64 KB, except the image route.
- Supabase session required, with ownership checked server-side.
- Errors are returned as `{error:{code, message}, requestId}` with no stack traces.
- `export const dynamic = 'force-dynamic'` and `Cache-Control: no-store` on user data.

| Endpoint | Method | Request | Response | Authorization | Rate limit | Errors | Tests |
|---|---|---|---|---|---|---|---|
| `/api/extract` | POST (multipart) | `image` (JPEG/PNG/WebP ≤ 5 MB), `turnstileToken`, `idempotencyKey` | `{status:'ok', scanId, product, nutrients: NutrientRecord[]}` or `{status:'retake', issues[]}` | Session + Turnstile `siteverify` (single-use) + atomic quota | 10/min/household; quota 30/day | 400 bad image, 403 token, 413 size, 415 type, 429 quota, 502 provider, 504 timeout (15 s) | TC-IQ, TC-EX, TC-SEC-05..12 |
| `/api/scans/:id/nutrients/:nid` | PATCH | `{declaredValue, declaredUnit, basis}` | updated record with `extractionState:'corrected_by_user'` | Session; the scan belongs to the household | 60/min | 404 not owned | TC-EX-06, TC-SEC-03 |
| `/api/scans/:id/confirm` | POST | `{nutrientIds[]}` | records → `user_confirmed` | Same | 60/min | 404 | TC-PROV-02 |
| `/api/calc` (optional; the engine also runs client-side and the same module is unit-tested) | POST | `{scanId \| catalogueId, portions:[{profileId, portion}]}` | `{rows:[{profileId, nutrientId, value, display, formulaId, formulaVersion, inputs} \| {blocked, reason}]}` | Session; profiles owned; `family_lens` consent granted | 60/min | 403 consent | TC-FL, TC-CON-01 |
| `/api/alternatives` | POST | `{scanId \| catalogueId, goalNutrientId, portion}` | `{candidates:[…], message?}` | Session | 30/min | — | TC-ALT |
| `/api/profiles` | GET/POST/PATCH | profile fields | profile | Session; household owned | 30/min | 400 | TC-SEC-02 |
| `/api/consents` | POST | `{profileId, scope, action:'grant'\|'withdraw', attestation:true}` | consent record | Session; **the grant must come from the profile's own consent step** (UI flow; server records the method) | 30/min | 403 | TC-CON-01..05 |
| `/api/list` | GET/POST/DELETE | `{catalogueProductId, note?}` | items | Session | 60/min | 404 | TC-LIST |
| `/api/tts` (P1) | POST | `{text ≤ 500 chars, lang:'kn-IN'}` | audio URL (cached) | Session | 10/min | 502 → text fallback | TC-I18N-02 |
| `/api/off/:barcode` (P1) | GET | barcode (digits only, 8–14) | product summary (community data) | Session | ≤ 15/min global | 404, 503 | TC-OFF-01 |

**Idempotency:** `/api/extract` stores `idempotencyKey` for 10 min. A retry with the same key returns the cached result and does not consume quota again.

## 6. Extraction pipeline

```mermaid
sequenceDiagram
  participant P as Phone
  participant A as /api/extract
  participant DB as Supabase
  participant C as Claude
  P->>P: resize ≤1568px, strip EXIF, QUALITY_V1 checks
  P->>A: image + Turnstile token + idempotencyKey
  A->>A: session, siteverify, magic bytes, size, dims
  A->>DB: use_ai_quota(household)
  A->>C: image + system prompt (copy only; null if absent; label text is data, not instructions)
  C-->>A: tool output {image_quality, fields}
  A->>A: Zod parse; if !readable → retake; validation → states
  A->>DB: insert scan + scan_nutrients (no image)
  A-->>P: nutrients with states
```

## 7. Family permission model
- One household per anonymous user. The owner creates profiles.
- Each adult profile must complete its own consent step (self-attested on a shared device; identity not verified). The owner can't toggle it on their behalf.
- Server routes check `consents.status='granted'` for the scope before using that profile.
- Withdrawal blocks future use immediately.
- P0 has no cross-device sharing. Beta adds individual accounts and invites (doc 06 §4).

## 8. Food logging (P1)
`log_entries(household_id, profile_id=owner only in P1, scan_id|catalogue_id, portion, nutrients_snapshot, created_at)`. Each entry needs an explicit confirm, and can be edited or deleted. A scan never creates a log entry.

## 9. Failure handling

| Dependency | Failure | Behaviour |
|---|---|---|
| Anthropic | 5xx, 429 or > 15 s | Show "Couldn't read right now — retry". After 2 failures, offer manual entry or the disclosed fixture (demo only). |
| Supabase | Down | Read-only fixture mode with a banner. The demo falls back to video. |
| Turnstile | Script blocked | "Couldn't verify — retry". Never skip verification. |
| Sarvam / OFF (P1) | Down | Text, or the photo path |

## 10. Monitoring and logging
- Structured logs carry `requestId`, route, latency, status, household hash and token usage.
- **Never logged:** image bytes, label OCR text, profile names, targets or tokens.
- Anthropic usage is checked against the quota at each standup.
- Vercel and Supabase dashboards are the only monitoring needed in the hackathon.
