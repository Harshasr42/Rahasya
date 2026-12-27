import type { RefMeta } from "./meta";

export const SUGAR_ALIASES_META: RefMeta = {
  id: "sugar-aliases",
  title: "Names of sugars as they appear in Indian ingredient lists",
  sourceUrl: "https://www.fssai.gov.in/",
  version: "RAHASYA-SUGAR-2",
  retrievedAt: "2026-12-06",
  status: "transcribed",
  notes: "Documents: FSSAI Food Products Standards and Food Additives Regulations, 2011. Sugars and syrups named in FSSAI product standards (sugar, khandsari, jaggery/gur, liquid glucose, dextrose, honey, invert sugar). Polyols are sweeteners, not sugars, and are listed separately.",
};

/** Lower-case, whole-word matches. Order matters only for display. */
export const SUGAR_ALIASES = [
  "sugar",
  "sucrose",
  "dextrose",
  "glucose",
  "fructose",
  "maltose",
  "invert sugar",
  "invert syrup",
  "liquid glucose",
  "glucose syrup",
  "corn syrup",
  "high fructose corn syrup",
  "malt extract",
  "maltodextrin",
  "jaggery",
  "gur",
  "khandsari",
  "honey",
  "cane sugar",
  "brown sugar",
] as const;

export const POLYOLS = ["maltitol", "sorbitol", "xylitol", "erythritol", "isomalt", "lactitol", "mannitol", "polyol"] as const;
