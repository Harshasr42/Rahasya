# T5 gold set — real Indian packets

One folder per packet, named by its id (lower case, digits, hyphens):

```
testdata/labels/
  truth.json
  parle-g-100g/
    nutrition.jpg      required: the nutrition table
    ingredients.jpg    optional: the ingredients / allergen side
    front.jpg          optional: the front (veg mark, claims)
  runs/<runId>/        written by a paid run: meta.json + one <id>.json per packet (model output only, no images)
```

Photos: JPEG, PNG or WebP, ≤ 5 MB, as a phone takes them (the same upload check as the app). Aim for 30–50 packets
with a spread of categories, sizes, glossy/curved packs and both one- and two-column tables.

## truth.json

Write what a careful person reads off the packet, never what you expect. Schema: `src/eval/truth.ts`.

```json
{
  "version": 1,
  "packets": [
    {
      "id": "parle-g-100g",
      "nutrients": [
        { "nutrient_id": "energy", "basis": "per_100g", "value": "454", "unit": "kcal" },
        { "nutrient_id": "sodium", "basis": "per_100g", "value": "270", "unit": "mg" }
      ],
      "allergens": { "present": ["wheat_gluten", "milk"], "may_contain": [] },
      "veg_mark": "green",
      "claims": [],
      "notes": "optional"
    }
  ]
}
```

- `nutrients`: every printed row, once per column (`per_100g`, `per_100ml`, `per_serving`, `per_pack`) and unit
  (`g`, `mg`, `mcg`, `kcal`, `kJ`). The value exactly as printed (`"0.5"`, not `"½"`). A row that is not printed is left out:
  anything the app shows outside this list counts as invented.
- `nutrient_id`: one of `src/types/nutrition.ts` `NUTRIENT_IDS`.
- `allergens`: groups from `src/data/refs/dietTerms.ts` (`milk`, `egg`, `peanut`, `tree_nut`, `wheat_gluten`, `soy`, …)
  that the ingredient list or "Contains" statement shows (`present`), or a "may contain / traces" statement (`may_contain`).
- `veg_mark`: `green`, `brown` or `none`. `claims`: each nutrition/health claim as printed.

## Commands (from `app/`)

- `node scripts/eval-extract.mjs plan` — free: validates everything and prints the exact number of model calls.
- `node --env-file=.env.local scripts/eval-extract.mjs run --paid-ok` — **paid, owner OK only**: one call per packet.
- `node scripts/eval-extract.mjs score [runId]` — free, offline: writes `docs/EXTRACTION-ACCURACY.md`.

Release gate: 0 invented values, ≥ 95 % exact match on core nutrients, ≥ 98 % allergen recall, ≥ 30 packets.
