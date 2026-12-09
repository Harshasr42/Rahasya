// The Stitch sample household (Rao family) as real app data, for the @stitch comparison only (never shipped).
// Values reproduce the Stitch Home figures: Ananya sugar 14/25 g, sodium 1,180/2,000 mg, protein 38/52 g,
// saturated fat 9/18 g, fibre 18/28 g; Rajesh sodium 1,420 mg; Aarav protein 24/34 g; Kamala nothing logged.
const meta = (id: string) => ({ id, updatedAt: "2026-12-08T00:00:00.000Z", deviceId: "stitch", deletedAt: null });
const ref = (nutrientId: string, type: string, value: string) => ({ nutrientId, type, value, origin: "self", setAt: "2026-12-08T00:00:00.000Z" });
const member = (id: string, name: string, colour: number, notes: string[], references: unknown[]) => ({
  ...meta(id), name, ageBand: "adult", sex: "unspecified", colour, diet: "unspecified", allergens: [], healthNotes: notes, references,
  consentAt: "2026-12-08T00:00:00.000Z", isSelf: id === "ananya", fieldTimes: {},
});
const amounts = (v: Record<string, string>) =>
  Object.fromEntries(["energy", "protein", "total_sugars", "added_sugars", "saturated_fat", "trans_fat", "sodium", "fibre"].map((k) => [k, { value: v[k] ?? "0", formula: null }]));
const entry = (id: string, memberId: string, day: string, v: Record<string, string>) => ({
  ...meta(id), memberId, day, productLabel: "Sample", productRef: "sample:stitch", sourceLabel: "Sample", portion: { kind: "servings", count: "1" },
  amounts: amounts(v), records: [], sample: true,
});

const dayBefore = (day: string) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function RAO_FAMILY(day: string) {
  return {
    deviceId: "stitch",
    members: [
      member("ananya", "Ananya", 0, ["watching_sugar"], [ref("added_sugars", "personal_limit", "25"), ref("total_sugars", "personal_limit", "25"), ref("protein", "recommended_intake", "52"), ref("saturated_fat", "personal_limit", "18"), ref("fibre", "recommended_intake", "28")]),
      member("rajesh", "Rajesh", 1, ["watching_salt"], [ref("sodium", "personal_limit", "2")]),
      member("aarav", "Aarav", 2, ["building_protein"], [ref("protein", "recommended_intake", "34")]),
      member("kamala", "Kamala", 3, ["watching_sugar"], [ref("added_sugars", "personal_limit", "25")]),
    ],
    entries: [
      entry("e1", "ananya", day, { total_sugars: "14", added_sugars: "14", sodium: "1.18", protein: "38", saturated_fat: "9", fibre: "18" }),
      entry("e2", "rajesh", day, { sodium: "1.42" }),
      entry("e3", "aarav", day, { protein: "24" }),
      // Yesterday's yogurt was eaten (Stitch "Yesterday, 6:20 PM · Logged"); it does not count towards today.
      { ...entry("e4", "aarav", dayBefore(day), { protein: "6" }), productRef: "5a5a0000-0000-4000-8000-000000000003" },
    ],
  };
}

/** Kind "scan" so the cards' source line reads as Stitch draws it (label photo, confirmed or not). */
export function RAO_RECENTS(now: Date) {
  const at = (h: number, m: number, daysAgo = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  return [
    { kind: "scan", ref: "5a5a0000-0000-4000-8000-000000000001", label: "Slurrp Farm Millet Cereal", at: at(8, 40), checkedAt: at(8, 40), saved: false, sample: true },
    { kind: "scan", ref: "5a5a0000-0000-4000-8000-000000000002", label: "NutriChoice Oats Biscuits", at: at(10, 15), checkedAt: null, saved: false, sample: true },
    { kind: "scan", ref: "5a5a0000-0000-4000-8000-000000000003", label: "Epigamia Natural Yogurt", at: at(18, 20, 1), checkedAt: at(18, 20, 1), saved: false, sample: true },
  ];
}

/** The Stitch insight product (Slurrp Farm Millet Cereal, 30 g serving) as a confirmed label scan. */
export function RAO_SCAN() {
  const rec = (nutrientId: string, printedName: string, declaredValue: string, declaredUnit: string) => ({
    nutrientId, printedName, declaredValue, declaredUnit, basis: "per_100g", servingQty: "30", servingUnit: "g", netQty: "250", netUnit: "g",
    piecesPerServing: null, pieceWeight: null, normalised: null, source: "package_photo", extractionState: "user_confirmed",
    evidenceStatus: "extracted_from_package_photo", unavailableReason: null, productId: "stitch-slurrp", variantId: "stitch-slurrp-v1", capturedAt: "2026-12-08T03:10:00.000Z",
  });
  return {
    scanId: "stitch-slurrp",
    product: { name: "Millet Cereal", brand: "Slurrp Farm", variant: null, netQty: "250", netUnit: "g", servingQty: "30", servingUnit: "g", piecesPerServing: null, fssaiLicence: null },
    nutrients: [rec("energy", "Energy", "390", "kcal"), rec("protein", "Protein", "11.3", "g"), rec("total_sugars", "Total Sugars", "14.3", "g"), rec("sodium", "Sodium", "120", "mg")],
  };
}

/** Review Nutrition Details / Calculate Portion sample: the Stitch label values, per 100 g, 30 g serving. */
export function RAO_LABEL(confirmed: boolean) {
  const rec = (nutrientId: string, declaredValue: string | null, declaredUnit: string, state = confirmed ? "user_confirmed" : "awaiting_confirmation") => ({
    id: nutrientId, nutrientId, printedName: nutrientId, declaredValue, declaredUnit: declaredValue === null ? null : declaredUnit, basis: "per_100g", servingQty: "30", servingUnit: "g",
    netQty: null, netUnit: null, piecesPerServing: null, pieceWeight: null, normalised: null, source: "package_photo",
    extractionState: declaredValue === null ? "not_declared" : state, evidenceStatus: confirmed ? "user_confirmed_against_package" : "extracted_from_package_photo",
    unavailableReason: declaredValue === null ? "not_declared" : null, productId: "stitch-slurrp", variantId: "stitch-slurrp-v1", capturedAt: "2026-12-08T03:10:00.000Z",
  });
  return {
    scanId: "stitch-slurrp",
    product: { name: confirmed ? "Millet Breakfast Cereal" : "Millet Breakfast Cereal (Ragi & Jowar)", brand: "Slurrp Farm", variant: null, netQty: null, netUnit: null, servingQty: "30", servingUnit: "g", piecesPerServing: null, fssaiLicence: null },
    nutrients: [
      rec("energy", "386", "kcal"), rec("protein", "11.4", "g"), rec("carbohydrate", "68.5", "g"), rec("total_sugars", "14.2", "g"), rec("added_sugars", "9", "g", confirmed ? "user_confirmed" : "needs_review"),
      rec("fibre", "7.8", "g"), rec("total_fat", "5.4", "g"), rec("saturated_fat", "1.2", "g", confirmed ? "user_confirmed" : "needs_review"), rec("trans_fat", null, "g"), rec("sodium", "210", "mg"),
    ],
  };
}
