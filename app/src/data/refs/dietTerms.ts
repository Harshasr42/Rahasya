import type { RefMeta } from "./meta";

export const DIET_TERMS_META: RefMeta = {
  id: "allergen-diet-terms",
  title: "Words that show an allergen group or a diet-relevant ingredient in an ingredient list",
  sourceUrl: "https://www.fssai.gov.in/",
  version: "RAHASYA-TERMS-2",
  retrievedAt: "2026-12-06",
  status: "transcribed",
  notes: "Document: FSSAI (Labelling and Display) Regulations, 2020. Allergen groups follow the FSSAI (Labelling and Display) Regulations, 2020 declaration list. The words are a matching aid compiled by RAHASYA, not a regulation. A match means the word is in the list; no match never means 'safe'.",
};

/** Allergen group → words (lower case, whole words). OFF tags (en:milk …) are matched separately. */
export const ALLERGEN_TERMS: Record<string, string[]> = {
  milk: ["milk", "milk solids", "milk powder", "skimmed milk", "buttermilk", "whey", "casein", "caseinate", "butter", "ghee", "cream", "cheese", "paneer", "curd", "lactose", "khoa", "yoghurt", "yogurt"],
  egg: ["egg", "eggs", "egg powder", "albumin", "egg yolk", "egg white"],
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts", "groundnut oil", "peanut oil"],
  tree_nut: ["almond", "almonds", "cashew", "cashews", "cashew nut", "pistachio", "walnut", "walnuts", "hazelnut", "hazelnuts", "badam", "kaju", "pista"],
  wheat_gluten: ["wheat", "wheat flour", "maida", "atta", "semolina", "sooji", "suji", "rava", "gluten", "barley", "rye", "oats", "malt"],
  soy: ["soy", "soya", "soybean", "soyabean", "soy lecithin", "soya lecithin"],
  fish: ["fish", "anchovy", "tuna", "sardine", "fish oil", "fish sauce"],
  crustacean: ["prawn", "prawns", "shrimp", "crab", "lobster", "crustacean"],
  sesame: ["sesame", "til", "gingelly", "sesame oil"],
  mustard: ["mustard", "mustard oil", "mustard seed", "rai", "sarson"],
  sulphite: ["sulphite", "sulfite", "sulphur dioxide", "metabisulphite", "metabisulfite"],
};
/**
 * Phrases whose words would otherwise match a group but are not that allergen → the word kept in their place
 * ("cocoa butter" is not dairy; "peanut butter" is still peanut). Matching aid compiled by RAHASYA.
 */
export const NOT_ALLERGEN_PHRASES: Record<string, string> = {
  "cocoa butter": "cocoa",
  "shea butter": "shea",
  "kokum butter": "kokum",
  "mango butter": "mango",
  "peanut butter": "peanut",
  "coconut milk": "coconut",
  "coconut cream": "coconut",
  "almond milk": "almond",
  "soy milk": "soy",
  "soya milk": "soya",
  "oat milk": "oats",
  "cream of tartar": "tartar",
};
/** OFF allergen/trace tags → our group. */
export const OFF_ALLERGEN_TAG: Record<string, string> = {
  "en:milk": "milk",
  "en:eggs": "egg",
  "en:peanuts": "peanut",
  "en:nuts": "tree_nut",
  "en:gluten": "wheat_gluten",
  "en:soybeans": "soy",
  "en:fish": "fish",
  "en:crustaceans": "crustacean",
  "en:sesame-seeds": "sesame",
  "en:mustard": "mustard",
  "en:sulphur-dioxide-and-sulphites": "sulphite",
};
/** INS numbers that are sulphites. */
export const SULPHITE_INS = ["220", "221", "222", "223", "224", "225", "226", "227", "228", "150b", "150d"];

/** Ingredients that do not fit a diet. Gelatin and other animal-derived items are listed by name only. */
export const DIET_TERMS: Record<"veg" | "egg" | "jain" | "vegan", string[]> = {
  veg: ["egg", "eggs", "egg powder", "albumin", "chicken", "mutton", "beef", "pork", "meat", "fish", "prawn", "shrimp", "gelatin", "gelatine", "lard", "tallow", "anchovy"],
  egg: ["chicken", "mutton", "beef", "pork", "meat", "fish", "prawn", "shrimp", "gelatin", "gelatine", "lard", "tallow", "anchovy"],
  jain: ["egg", "eggs", "chicken", "mutton", "meat", "fish", "gelatin", "gelatine", "honey", "onion", "garlic", "potato", "carrot", "beetroot", "radish", "ginger", "yam", "sweet potato"],
  vegan: ["milk", "milk solids", "milk powder", "buttermilk", "whey", "casein", "butter", "ghee", "cream", "cheese", "paneer", "curd", "lactose", "egg", "eggs", "honey", "gelatin", "gelatine", "chicken", "meat", "fish"],
};
