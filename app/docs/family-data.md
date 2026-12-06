# Family data: where it lives and how it moves (Phase C)

| Data | Where | Why |
|---|---|---|
| Members: name, age band, sex, avatar colour, diet, allergens, health notes, limits/targets, consent time | **This device** (IndexedDB `rahasya-family`, memory fallback with a visible note) | Health information stays local; works offline |
| Daily log ("Add to today" only) with engine-computed amounts and the product's records | **This device** | Scanning, comparing and the cart never log anything |
| Optional server copy (profiles, targets, log) | Supabase `profiles` / `user_targets` / `log_entries` — **off** | Needs migration 0002 (approval gate) and the user turning it on |

**Sync model** (`src/family/sync.ts`, tested): stable client UUIDs + `updatedAt` + `deviceId` on every record; tombstones (`deletedAt`) always win, so a deleted member is never restored; log entries are append-only (two devices' additions both survive), an edited entry is last-write-wins on that entry; member edits are last-write-wins **per field**, and a field changed on both devices is returned as a conflict for the UI; merging is idempotent. Status shown today: "Saved on this device".

**Consent:** an adult who is not the device owner must agree; the time is stored on the member (`consentAt`). Children are managed by the parent.

**User isolation (server, later):** RLS on every table with the anonymous Supabase user; to be verified with two independent anonymous users in the PGlite dry run and on Supabase after approval.

**Never:** family or health fields are not sent to AI, the server (until sync is turned on), logs, analytics, public share links or the service worker — enforced by `tests/privacy-boundary.test.ts`.

**Export / delete:** More → Privacy and your data: JSON export of live records; "Delete all" clears the device store (server copy too, once sync exists). Deleting one member removes only that member and their entries.

**References** (`src/nutrition/references.ts`): WHO sodium < 2 g/day for adults (≥ 16; our adult bands only); WHO saturated fat < 10 % and trans fat < 1 % of energy, derived only from the member's own energy figure. ICMR-NIN numbers are not reproduced (permission required, see `src/data/references.ts`); users enter numbers they were given. Children never get adult values. Total and added sugars have no system reference and are never compared with a free-sugars limit. "Reference values, not medical advice."
