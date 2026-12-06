# Phase C report — Family Lens (2026-12-06, branch `final-build`, fast mode)

## Done
- **Device-first family data** (`src/family/*`, `docs/family-data.md`):
  - members with name, age band, sex, avatar, diet, allergens, health notes, own limits and targets, and consent for other adults;
  - a daily log;
  - IndexedDB storage, with a memory fallback that tells the user when it's in use;
  - optimistic saves that roll back on failure.
- **Sync rules** (`sync.ts`): tombstones, per-field last-write-wins with conflicts reported, an append-only log, idempotent merges. Server sync stays **off** until migration 0002 is approved; the screen says "Saved on this device".
- **References** (`nutrition/references.ts`), each typed and cited:
  - WHO sodium < 2 g/day for adults only;
  - WHO saturated fat < 10% and trans fat < 1% of energy, derived only from the member's own energy figure, with the formula shown;
  - no adult values for children;
  - no system limit for total or added sugars;
  - ICMR numbers are not reproduced (NIN permission is required), so users enter the numbers they were given.
- **Status** (`nutrition/familyStatus.ts`): green/amber/red only for limits; targets show "reached" (never red); estimates are neutral (≈); missing values make the day "incomplete" (never coloured).
- **UI:**
  - Family tab: members with today's status words;
  - member page: bars with icon, words, % and reference label; other amounts listed; today's entries (change portion, delete, undo); a 7-day strip with a text key and screen-reader text; plain observations;
  - add/edit sheet with drag-to-dismiss;
  - delete one member (with confirmation);
  - **"Who is this for?"** on every product: pick a person and their portion, preview what it means for their day, explicit **Add to today** with Undo;
  - **More → Privacy and your data**: JSON export, delete all (with confirmation).
- **Privacy boundary test:** family code is never imported by server or AI code, never logs, never calls the network, and uses IndexedDB only.
- **Removed:** the old product-centred Family screen, ProfilesSheet and FamilyLensChart. `components/family.ts` (the server API client) is kept for the future sync.

## Numbers
| Check | Result |
|---|---|
| Unit tests | **384** |
| `tsc` | ✓ |
| `eslint` | 0 problems |
| `next build` | ✓ |
| Secret scan | 0 hits |
| Playwright E2E (all suites, 3 widths) | **141 / 141** |

## Safeguards
| Safeguard | How it was met |
|---|---|
| **S4** | No new server routes; family data never leaves the device |
| **S6** | Family screens added to the visual and axe suite; findings fixed: contrast, clutter, a duplicate label |
| **S7** | Light usability round **pending**: it needs people |
| **S8** | FM-00..10 pass |

## Open / pending
| Item | Status |
|---|---|
| Server sync | Behind migration 0002 (approval); RLS check with two anonymous users |
| Optional family cart and weekly report | Moved to the end, at the user's request |
| Allergen 4-state alerts per member on products | Phase B label intelligence |
| WHO citation URLs | Should be spot-checked by the team |

## Next
Phase B part: Compare "Why this?" panel (and tighter category matching). Then Phase D: AI bill summary, Kannada WhatsApp assistant.
