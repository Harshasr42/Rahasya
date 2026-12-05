# Catalogue transcription sheets (T-41, T-42)

1. Copy `TEMPLATE.csv` to `sheet-a.csv` (Voice) and `sheet-b.csv` (Brain or Pipe). Sheet B is done **without seeing sheet A**.
2. One row per printed nutrient per column (basis). Repeat the product columns on every row.
   - `value`: exactly as printed (plain decimal). Leave empty when not printed, and set `unavailable_reason` (`not_declared` / `not_readable`).
   - `unit`: g, mg, mcg, kcal or kJ. `basis`: per_100g, per_100ml, per_serving or per_pack.
   - `allergens_declared`: verbatim; empty = not available ("none declared" ≠ "allergen-free").
   - `ingredients`: verbatim (quote the cell if it contains commas).
3. Run `node --env-file=.env.local scripts/seed-catalogue.ts catalogue/sheet-a.csv catalogue/sheet-b.csv "notes"`.
   Any mismatch is listed and nothing is seeded. Re-read the physical pack, fix the sheet(s), log the resolution in the notes, and rerun.

Only real products. Never invent values.
