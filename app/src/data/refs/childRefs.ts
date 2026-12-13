import type { RefMeta } from "./meta";

export const FSSAI_LD_SCHEDULE2_META: RefMeta = {
  id: "fssai-ld-2020-schedule-2",
  title: "Food Safety and Standards (Labelling and Display) Regulations, 2020 — Schedule II, Mandatory declarations",
  sourceUrl: "https://www.fssai.gov.in/upload/uploadfiles/files/Compendium_Labelling_Display_23_09_2022.pdf",
  version: "Compendium Version IV (23.09.2022), as operationalised by Direction STD/SP-08/A1.2022/N-01-Part (1), 17 June 2022",
  retrievedAt: "2026-12-13",
  status: "verified",
  notes:
    "Schedule II 1(1) item 3: added caffeine → 'CONTAINS CAFFEINE'. Schedule II 1(3) item 3 and 1(4) item 1: " +
    "'Not recommended for children' is required for acesulfame potassium, aspartame-acesulfame salt and saccharins; " +
    "aspartame alone carries 'for children suffering from seizure disorders' (not all children), so it is not in CHILD_SWEETENERS. " +
    "Sucralose, neotame and steviol glycosides carry only 'This contains …', so they are not flagged for children over 2. " +
    "The beverage-standard caffeine caution was not read and is not used.",
};

export const WHO_CF_2023_META: RefMeta = {
  id: "who-complementary-feeding-2023",
  title: "WHO Guideline for complementary feeding of infants and young children 6–23 months of age (2023) — Recommendation 5",
  sourceUrl: "https://www.who.int/publications/i/item/9789240081864",
  version: "2023, section 3.5.1, p. 32",
  retrievedAt: "2026-12-13",
  status: "verified",
  notes:
    "Recommendation 5: a. Foods high in sugar, salt and trans fats should not be consumed; b. Sugar-sweetened beverages should " +
    "not be consumed; c. Non-sugar sweeteners should not be consumed (all strong). No numeric 'high' is given, so RAHASYA " +
    "shows a Check (never Avoid) when added sugar or a sweetener is listed, and names the recommendation.",
};

/** Words in an ingredient list for which FSSAI requires "Not recommended for children" (Schedule II). */
export const CHILD_SWEETENERS = ["acesulfame", "acesulfame k", "acesulfame potassium", "saccharin", "saccharins"] as const;
/** INS numbers (already in insCodex) for the same: 950 acesulfame potassium. */
export const CHILD_SWEETENER_INS = ["950"] as const;
/** Non-sugar sweeteners by name (WHO Rec 5c applies for under-2s). Polyols are not included. */
export const NON_SUGAR_SWEETENERS = ["acesulfame", "aspartame", "saccharin", "saccharins", "sucralose", "neotame", "stevia", "steviol", "artificial sweetener", "artificial sweeteners", "non caloric sweetener", "non nutritive sweetener"] as const;
/** INS numbers in insCodex with the function "sweetener" only (not polyols): 950, 951, 955, 960. */
export const NON_SUGAR_SWEETENER_INS = ["950", "951", "955", "960"] as const;
export const CAFFEINE_TERMS = ["caffeine", "contains caffeine"] as const;
