"use client";
// "Why should I trust these numbers?" — doc 03 §8 items 1–6, doc 03 §2 FSSAI lines (TC-TRUST-01/02).
import type { ProductInfo } from "@/contracts";
import { t } from "@/lib/i18n";
import type { NutrientRecord } from "@/types/nutrition";
import { IconExternal } from "./icons";
import { EvidenceStamp, Expander } from "./ui";

const FOSCOS = "https://foscos.fssai.gov.in/";
const RECALLS = "https://foscos.fssai.gov.in/food-recall";

function Item({ n, title, children }: { n: number; title?: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-hair pt-3 first:border-0 first:pt-0">
      <dt className="flex items-center gap-2 font-bold">
        <span className="grid size-6 place-items-center rounded-full bg-ink text-[12px] text-paper">{n}</span>
        {title}
      </dt>
      <dd className="mt-1.5 pl-8 text-[15px]">{children}</dd>
    </div>
  );
}

export function TrustPanel({ product, nutrients, sample, capturedAt }: { product: ProductInfo; nutrients: NutrientRecord[]; sample: boolean; capturedAt: string | null }) {
  const unresolved = nutrients.filter((n) => n.declaredValue === null || n.extractionState === "needs_review");
  return (
    <Expander label={t("family.whyTrust")} className="mt-6" tone="panel">
      <dl className="space-y-3">
        <Item n={1} title={t("family.trustIdentity")}>
          {[product.brand, product.name, product.variant].filter(Boolean).join(" · ") || t("reason.not_extracted")}
          {product.netQty && ` · ${product.netQty} ${product.netUnit ?? ""}`}
          {capturedAt && ` · ${capturedAt.slice(0, 10)}`}
          {sample && ` · ${t("app.sampleBadge")}`}
        </Item>
        <Item n={2} title={t("family.trustEvidence")}>
          <ul className="space-y-1.5">
            {nutrients.map((n, i) => (
              <li key={n.id ?? `${n.nutrientId}-${i}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>{n.printedName}</span>
                {n.declaredValue === null ? <span className="text-ink-2">{t(`reason.${n.unavailableReason ?? "not_extracted"}`)}</span> : <EvidenceStamp status={n.evidenceStatus} />}
              </li>
            ))}
          </ul>
        </Item>
        <Item n={3}>{t("family.trustCalculation")}</Item>
        <Item n={4}>
          <p>{t("family.trustFssaiRules")}</p>
          <p className="mt-1">
            <a className="inline-flex items-center gap-1 underline decoration-turmeric decoration-2" href={FOSCOS} target="_blank" rel="noopener noreferrer">
              {t("family.trustLicence")} <IconExternal size={14} />
            </a>
          </p>
          <p className="mt-1">
            <a className="inline-flex items-center gap-1 underline decoration-turmeric decoration-2" href={RECALLS} target="_blank" rel="noopener noreferrer">
              {t("family.trustRecall")} <IconExternal size={14} />
            </a>
          </p>
        </Item>
        <Item n={5} title={t("family.trustUnresolved")}>
          {unresolved.length
            ? unresolved.map((n) => `${n.printedName}: ${n.declaredValue === null ? t(`reason.${n.unavailableReason ?? "not_extracted"}`) : t("state.needs_review")}`).join("; ")
            : t("family.noneUnresolved")}
        </Item>
        <Item n={6}>
          <strong>{t("family.trustNoDb")}</strong>
        </Item>
      </dl>
    </Expander>
  );
}
