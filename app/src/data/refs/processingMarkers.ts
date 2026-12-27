import type { RefMeta } from "./meta";

export const PROCESSING_MARKERS_META: RefMeta = {
  id: "processing-markers",
  title: "Additive classes that mark an ultra-processed product, and names of palm oil",
  sourceUrl: "https://doi.org/10.1017/S1368980018003762",
  version: "Monteiro et al., Public Health Nutrition 2019;22(5):936-941",
  retrievedAt: "2026-12-27",
  status: "transcribed",
  notes: "Only the additive classes named in the paper are used. A match states what the ingredient list names; it is not a health judgement. The palm oil names are a matching aid compiled by RAHASYA.",
};

/** Function words as written in insCodex.ts, so a listed INS number is matched through its class. */
export const MARKER_CLASSES = ["flavour enhancer", "colour", "emulsifier", "emulsifying salt", "sweetener", "thickener", "anti-foaming agent", "bulking agent", "carbonating agent", "foaming agent", "gelling agent", "glazing agent"] as const;
export const FLAVOUR_TERMS = ["flavour", "flavours", "flavouring", "flavourings", "flavor", "flavors", "flavoring", "flavouring substances"] as const;
export const PALM_TERMS = ["palm", "palmolein"] as const;
