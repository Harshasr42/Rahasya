// Deterministic replies for the WhatsApp assistant. Numbers come from the engine (quickRows); the AI is not used to
// write replies at all. Kannada wording is a template pending native-speaker review; numbers and units are identical.
import { quickRows, displayName } from "@/lib/productView";
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";

export interface WaProduct {
  name: string | null;
  brand: string | null;
  nutrients: NutrientRecord[];
  source: "open_food_facts" | "catalogue";
}
export interface Reply {
  en: string;
  kn: string;
}

const SHOWN: NutrientId[] = ["total_sugars", "sodium", "energy", "saturated_fat", "protein"];
const EN: Record<string, string> = { total_sugars: "sugar", sodium: "sodium", energy: "energy", saturated_fat: "saturated fat", protein: "protein" };
const KN: Record<string, string> = { total_sugars: "ಸಕ್ಕರೆ", sodium: "ಸೋಡಿಯಂ", energy: "ಶಕ್ತಿ", saturated_fat: "ಸ್ಯಾಚುರೇಟೆಡ್ ಕೊಬ್ಬು", protein: "ಪ್ರೋಟೀನ್" };
const SRC_EN = { open_food_facts: "Source: Open Food Facts community data, not checked against your packet.", catalogue: "Source: RAHASYA's checked catalogue." };
const SRC_KN = { open_food_facts: "ಮೂಲ: Open Food Facts ಸಮುದಾಯ ಮಾಹಿತಿ, ನಿಮ್ಮ ಪ್ಯಾಕೆಟ್‌ನೊಂದಿಗೆ ಪರಿಶೀಲಿಸಿಲ್ಲ.", catalogue: "ಮೂಲ: RAHASYA ಪರಿಶೀಲಿತ ಪಟ್ಟಿ." };

const label = (p: WaProduct) => displayName(p.brand, p.name) || "This product";
const labelKn = (p: WaProduct) => displayName(p.brand, p.name) || "ಈ ಉತ್ಪನ್ನ";

function amounts(p: WaProduct, portion: Portion): { id: NutrientId; display: string }[] {
  const rows = quickRows(p.nutrients, portion);
  return SHOWN.flatMap((id) => {
    const r = rows.find((x) => x.nutrientId === id);
    return r && r.kind === "calculated" ? [{ id, display: r.display }] : [];
  });
}
const dimOf = (p: WaProduct): "g" | "ml" => (p.nutrients.some((n) => n.basis === "per_100ml" && n.declaredValue !== null) ? "ml" : "g");

export function lookupReply(p: WaProduct, grams?: string): Reply {
  const unit = dimOf(p);
  const portion: Portion = { kind: "quantity", value: grams ?? "100", unit };
  const a = amounts(p, portion);
  if (!a.length) return { en: `${label(p)}: no usable nutrition values in this record. Photograph the label in the RAHASYA app.`, kn: `${labelKn(p)}: ಈ ದಾಖಲೆಯಲ್ಲಿ ಬಳಸಬಹುದಾದ ಪೋಷಕಾಂಶ ಮಾಹಿತಿ ಇಲ್ಲ. RAHASYA ಆ್ಯಪ್‌ನಲ್ಲಿ ಲೇಬಲ್‌ನ ಫೋಟೋ ತೆಗೆಯಿರಿ.` };
  const where = grams ? `In ${grams} ${unit}` : `Per 100 ${unit}`;
  const whereKn = grams ? `${grams} ${unit} ನಲ್ಲಿ` : `ಪ್ರತಿ 100 ${unit} ಗೆ`;
  return {
    en: `${label(p)} — ${where}: ${a.map((x) => `${EN[x.id]} ${x.display}`).join(", ")}. ${SRC_EN[p.source]}`,
    kn: `${labelKn(p)} — ${whereKn}: ${a.map((x) => `${KN[x.id]} ${x.display}`).join(", ")}. ${SRC_KN[p.source]}`,
  };
}

/** Two products, nutrient by nutrient, same basis only. Never an overall winner. */
export function compareReply(a: WaProduct, b: WaProduct): Reply {
  if (dimOf(a) !== dimOf(b)) return { en: "These two can't be compared: one is per 100 g and the other per 100 ml.", kn: "ಇವೆರಡನ್ನೂ ಹೋಲಿಸಲು ಆಗುವುದಿಲ್ಲ: ಒಂದು ಪ್ರತಿ 100 g, ಇನ್ನೊಂದು ಪ್ರತಿ 100 ml." };
  const unit = dimOf(a);
  const portion: Portion = { kind: "quantity", value: "100", unit };
  const A = new Map(amounts(a, portion).map((x) => [x.id, x.display]));
  const B = new Map(amounts(b, portion).map((x) => [x.id, x.display]));
  const en: string[] = [];
  const kn: string[] = [];
  for (const id of SHOWN) {
    const x = A.get(id);
    const y = B.get(id);
    if (!x || !y) {
      en.push(`${EN[id]}: can't compare (missing in one record)`);
      kn.push(`${KN[id]}: ಹೋಲಿಸಲು ಆಗದು (ಒಂದು ದಾಖಲೆಯಲ್ಲಿ ಇಲ್ಲ)`);
      continue;
    }
    en.push(`${EN[id]} ${x} vs ${y}`);
    kn.push(`${KN[id]} ${x} / ${y}`);
  }
  return {
    en: `Per 100 ${unit} — ${label(a)} vs ${label(b)}: ${en.join("; ")}. No overall winner: choose by what matters to you.`,
    kn: `ಪ್ರತಿ 100 ${unit} — ${labelKn(a)} / ${labelKn(b)}: ${kn.join("; ")}. ಒಟ್ಟಾರೆ ವಿಜೇತ ಇಲ್ಲ.`,
  };
}

export const HELP: Reply = {
  en: "Send or say a barcode number (for example 8909106018327). Add an amount like \"30 g\" for a portion, or two barcodes to compare.",
  kn: "ಬಾರ್‌ಕೋಡ್ ಸಂಖ್ಯೆಯನ್ನು ಕಳುಹಿಸಿ ಅಥವಾ ಹೇಳಿ (ಉದಾ. 8909106018327). ಭಾಗಕ್ಕೆ \"30 ಗ್ರಾಂ\" ಸೇರಿಸಿ, ಹೋಲಿಸಲು ಎರಡು ಬಾರ್‌ಕೋಡ್ ಕಳುಹಿಸಿ.",
};
export const NOT_FOUND: Reply = {
  en: "No exact match for that barcode. Open the RAHASYA app and photograph the nutrition label.",
  kn: "ಆ ಬಾರ್‌ಕೋಡ್‌ಗೆ ನಿಖರ ಹೊಂದಾಣಿಕೆ ಸಿಗಲಿಲ್ಲ. RAHASYA ಆ್ಯಪ್‌ನಲ್ಲಿ ಪೋಷಕಾಂಶ ಲೇಬಲ್‌ನ ಫೋಟೋ ತೆಗೆಯಿರಿ.",
};
export const UNSURE: Reply = {
  en: "A record exists for that barcode, but I can't be sure it is the same product as your packet. Open the RAHASYA app to check which product it is, or photograph its nutrition label there.",
  kn: "ಆ ಬಾರ್‌ಕೋಡ್‌ಗೆ ದಾಖಲೆ ಇದೆ, ಆದರೆ ಅದು ನಿಮ್ಮ ಪ್ಯಾಕೆಟ್‌ನ ಉತ್ಪನ್ನವೇ ಎಂದು ಖಚಿತವಿಲ್ಲ. ಯಾವ ಉತ್ಪನ್ನ ಎಂದು ಪರಿಶೀಲಿಸಲು RAHASYA ಆ್ಯಪ್ ತೆರೆಯಿರಿ, ಅಥವಾ ಅಲ್ಲಿ ಪೋಷಕಾಂಶ ಲೇಬಲ್‌ನ ಫೋಟೋ ತೆಗೆಯಿರಿ.",
};
export const UNAVAILABLE: Reply = {
  en: "The product database didn't answer. Please try again in a minute.",
  kn: "ಉತ್ಪನ್ನ ಮಾಹಿತಿ ಸಿಗಲಿಲ್ಲ. ಒಂದು ನಿಮಿಷದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
};
export const DIDNT_HEAR: Reply = {
  en: "Sorry, I couldn't understand the voice note. Please type or say the barcode number again.",
  kn: "ಕ್ಷಮಿಸಿ, ಧ್ವನಿ ಸಂದೇಶ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಬಾರ್‌ಕೋಡ್ ಸಂಖ್ಯೆಯನ್ನು ಮತ್ತೆ ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಹೇಳಿ.",
};
export const SLOW_DOWN: Reply = { en: "Too many messages — please wait a minute.", kn: "ತುಂಬಾ ಸಂದೇಶಗಳು — ದಯವಿಟ್ಟು ಒಂದು ನಿಮಿಷ ಕಾಯಿರಿ." };
