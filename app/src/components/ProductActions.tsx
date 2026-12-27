"use client";
// Two things a user can do with the product in hand: send its label facts on WhatsApp (preview first, they press send),
// or report a label problem (Rahasya Connect: reviewed summary, then the official FSSAI portal).
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { RahasyaConnect } from "./RahasyaConnect";
import { Sheet, Sym } from "./ui";
import { SK } from "./stitchKit";
import { currentLang, t, type Lang } from "@/lib/i18n";
import { notThisPacket } from "@/lib/productView";
import { nutritionSummary, whatsappLink } from "@/share/nutritionSummary";
import { useApp, type CurrentProduct } from "./AppState";
import type { Portion } from "@/types/nutrition";

function ShareSheet({ scan, portion, onClose }: { scan: CurrentProduct; portion: Portion; onClose: () => void }) {
  const [lang, setLang] = useState<Lang>(currentLang());
  const [copied, setCopied] = useState<boolean | null>(null);
  const text = nutritionSummary(scan, portion, lang);
  return (
    <Sheet title={t("share.title")} onClose={onClose}>
      <div className="flex gap-gutter-sm" role="radiogroup" aria-label={t("share.language")}>
        {(["en", "kn"] as const).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => (setLang(l), setCopied(null))} className={`px-gutter-lg py-gutter-xs rounded-full border font-label text-label-md ${lang === l ? "bg-primary text-on-primary border-primary" : "bg-surface-container-low border-outline-variant text-on-surface"}`}>
            {l === "en" ? "English" : "ಕನ್ನಡ"}
          </button>
        ))}
      </div>
      <pre data-share-preview lang={lang} className="my-gutter-md whitespace-pre-wrap break-words rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md font-body text-body-sm text-on-surface">{text}</pre>
      <p className="mb-gutter-md font-body text-body-sm text-on-surface-variant">{t("share.note")}</p>
      <div className="flex flex-col gap-gutter-sm">
        <a href={whatsappLink(text)} target="_blank" rel="noopener noreferrer" className={SK.primary}>
          <Sym name="send" className="text-[20px]" />
          <span>{t("share.open")}</span>
        </a>
        <button type="button" className={SK.secondary} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>
          {t(copied ? "share.copied" : "share.copy")}
        </button>
        {copied === false && <p role="alert" className="font-body text-body-sm text-error">{t("share.copyFailed")}</p>}
      </div>
    </Sheet>
  );
}

export function ProductActions({ scan, portion }: { scan: CurrentProduct; portion: Portion }) {
  // ?connect=1 (Home's Rahasya Connect icon) opens the report straight away.
  const asked = useSearchParams().get("connect") === "1";
  const [open, setOpen] = useState<"share" | "report" | null>(asked ? "report" : null);
  const router = useRouter();
  const { update } = useApp();
  const link = "inline-flex items-center justify-center gap-gutter-xs py-gutter-sm font-label text-label-md text-primary hover:underline";
  return (
    <div data-product-actions className="flex flex-wrap items-center justify-center gap-x-gutter-lg">
      <button type="button" className={link} onClick={() => setOpen("share")}>
        <Sym name="share" className="text-[18px]" />
        <span>{t("share.button")}</span>
      </button>
      {scan.product.dataSource !== "estimate" && <button
        type="button"
        className={link}
        onClick={() => {
          // This product becomes A (or B, if A is already another product); Compare asks for the other one.
          update((d) => {
            const { a, b } = d.compare;
            if (a?.scanId === scan.scanId || b?.scanId === scan.scanId) return {};
            return { compare: a && !b ? { a, b: scan } : { a: scan, b } };
          });
          router.push("/compare");
        }}
      >
        <Sym name="compare_arrows" className="text-[18px]" />
        <span>{t("p5.cmp.compareWith")}</span>
      </button>}
      {/* A label problem can only be reported from this packet's own record. */}
      {!notThisPacket(scan.product) && <button type="button" className={link} onClick={() => setOpen("report")}>
        <Sym name="flag" className="text-[18px]" />
        <span>{t("share.report")}</span>
      </button>}
      {open === "share" && <ShareSheet scan={scan} portion={portion} onClose={() => setOpen(null)} />}
      {open === "report" && !notThisPacket(scan.product) && <RahasyaConnect scan={scan} onClose={() => setOpen(null)} onPreference={() => router.push("/choose")} />}
    </div>
  );
}
