// TC-RC-03/04/05/07/09 (logic level) — doc 07 §7. UI-level TC-RC checks are in the E2E checklist.
import { describe, expect, it } from "vitest";
import { buildSummary, RAHASYA_STEPS, type SummaryInput } from "./rahasya";
import { t } from "@/lib/i18n";
import { FSSAI_PORTAL } from "@/components/ConcernLink";

const labels: SummaryInput["labels"] = {
  product: "Product",
  variant: "Variant",
  brand: "Brand",
  licence: "FSSAI licence no.",
  batch: "Batch / lot",
  mfgDate: "Manufacturing date",
  expiryDate: "Expiry / best before",
  purchasePlace: "Where you bought it",
  purchaseDate: "When you bought it",
  describe: "Describe what you noticed",
};
const base: SummaryInput = {
  category: "misleading_claim",
  categoryLabel: "Suspected misleading nutrition or health claim",
  product: { name: null, brand: null, variant: null, fssaiLicence: null },
  productConfirmed: true,
  user: {},
  labels,
  notAvailable: "not available",
};

describe("Rahasya Connect summary", () => {
  it("TC-RC-03 empty fixture fields → 'not available'", () => {
    const s = buildSummary(base);
    expect(s.split("\n").filter((l) => l.endsWith(": not available"))).toHaveLength(10);
  });
  it("TC-RC-04 invents no batch, licence, ingredient or manufacturer", () => {
    const s = buildSummary({ ...base, product: { name: "Biscuit", brand: null, variant: null, fssaiLicence: null } });
    expect(s).toContain("Batch / lot: not available");
    expect(s).toContain("FSSAI licence no.: not available");
    expect(s).toContain("Brand: not available");
    expect(s.toLowerCase()).not.toContain("ingredient");
  });
  it("unconfirmed product fields are never used", () => {
    const s = buildSummary({ ...base, productConfirmed: false, product: { name: "Biscuit", brand: "X", variant: "Y", fssaiLicence: "123" } });
    expect(s).not.toContain("Biscuit");
    expect(s).not.toContain("123");
  });
  it("TC-RC-05 contains no profile, target or health data (the input type has none to include)", () => {
    const s = buildSummary({ ...base, user: { description: "Front says 'no added sugar'" } });
    for (const word of ["Appa", "Amma", "target", "diabet", "%"]) expect(s).not.toContain(word);
    expect(Object.keys(base)).not.toContain("profiles");
  });
  it("TC-RC-07 the link is exactly the official FSSAI URL and the disclaimer wording is fixed", () => {
    expect(FSSAI_PORTAL).toBe("https://foscos.fssai.gov.in/consumergrievance/Food");
    expect(t("rahasya.disclaimer")).toBe("RAHASYA helps you prepare. You submit on the official portal; FSSAI and the authorities handle the complaint.");
  });
  it("TC-RC-09 no 'submitted' or 'resolved' state exists; the strongest is 'portal opened'", () => {
    expect(RAHASYA_STEPS.at(-1)).toBe("portal_opened");
    expect(RAHASYA_STEPS.join(" ")).not.toMatch(/submit|resolv/);
    expect(t("rahasya.portalOpened")).toBe("Portal opened");
  });
  it("TC-RC-02 neutral explanation: a correctly declared high sugar level is not a violation", () => {
    expect(t("rahasya.explain.misleading_claim")).toContain("is not by itself a labelling violation");
  });
});
