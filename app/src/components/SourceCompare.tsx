"use client";
// "Compare sources": collapsed until the user opens it, so no source is asked by merely looking at a product. Shows
// which sources were checked, each field's value per source, candidates to confirm, and ways to recover.
import { apiUrl } from "@/lib/apiUrl";
import Link from "next/link";
import { useRef, useState } from "react";
import { useApp, type CurrentProduct } from "./AppState";
import { Sym } from "./ui";
import { Badge, Banner, nutrientName, ProductTile, SK } from "./stitchKit";
import { t } from "@/lib/i18n";
import { buildRecovery } from "@/products/recovery";
import { trustRequest } from "@/trust/fromScan";
import type { FieldState, FieldVerdict, TrustReport, TrustRequest } from "@/trust/types";

type State = { k: "idle" } | { k: "loading" } | { k: "error"; code: string } | { k: "done"; report: TrustReport; key: string };

const TONE: Record<FieldState, "success" | "warning" | "error" | "neutral"> = { agrees: "success", conflicts: "error", needs_verification: "warning", possibly_outdated: "warning", single_source: "neutral", missing: "neutral" };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);
const fieldName = (f: FieldVerdict["field"]) => (f === "ingredients" || f === "allergens" ? t(`trust.field.${f}`) : nutrientName(f));
const reasonText = (code: string) => {
  const key = `trust.why.${code.split(":")[0]}`;
  const out = t(key);
  return out === key ? t("trust.why.other") : out;
};

export function SourceCompare({ scan }: { scan: CurrentProduct }) {
  const { data, update } = useApp();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ k: "idle" });
  const [picked, setPicked] = useState<TrustRequest["confirmed"]>(null);
  const run = useRef(0);
  const key = JSON.stringify(trustRequest(scan, data.identity));
  if (data.mode?.kind === "fixture") return null; // sample data is never checked against real sources

  async function check(confirmed: TrustRequest["confirmed"]) {
    const mine = ++run.current;
    setPicked(confirmed);
    setState({ k: "loading" });
    try {
      const res = await fetch(apiUrl("/api/products/verify"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(trustRequest(scan, data.identity, confirmed)) });
      const body = (await res.json().catch(() => null)) as (TrustReport & { error?: { code: string } }) | null;
      if (mine !== run.current) return;
      setState(res.ok && body ? { k: "done", report: body, key } : { k: "error", code: body?.error?.code === "rate_limited" ? "rate_limited" : "failed" });
    } catch {
      if (mine === run.current) setState({ k: "error", code: "offline" });
    }
  }

  function toggle() {
    setOpen((o) => !o);
    if (!open && state.k === "idle") void check(null);
  }

  /** Keep the barcode and name while the user takes another route to identify the product. */
  const keep = () => update({ recovery: buildRecovery({ reason: "insufficient", barcode: scan.product.barcode ?? data.barcodeDraft ?? null, query: scan.product.name, entry: data.entry }), barcodeDraft: scan.product.barcode ?? data.barcodeDraft });
  const code = scan.product.barcode;
  const ways = [
    { href: code ? `/scan?barcode=${encodeURIComponent(code)}` : "/scan", icon: "photo_camera", label: t("trust.photo") },
    { href: "/search", icon: "search", label: t("trust.search") },
    { href: "/barcode", icon: "qr_code_scanner", label: t("trust.barcode") },
    { href: "/scan?manual=1", icon: "edit", label: t("trust.type") },
  ];

  return (
    <section aria-label={t("trust.title")} className={SK.section}>
      <button type="button" aria-expanded={open} onClick={toggle} className={`${SK.secondary} justify-between`}>
        <span className="inline-flex items-center gap-gutter-sm">
          <Sym name="fact_check" className="text-[20px]" />
          {t("trust.title")}
        </span>
        <Sym name={open ? "expand_less" : "expand_more"} className="text-[20px]" />
      </button>
      {open && (
        <div className={`${SK.card} flex flex-col gap-gutter-md`} aria-live="polite">
          {state.k === "loading" && <p role="status" className="font-body text-body-md text-on-surface">{t("trust.checking")}</p>}
          {state.k === "error" && (
            <Banner tone="warning" icon="cloud_off" title={t(`trust.error.${state.code}`)} actions={<button type="button" className={SK.pillPrimary} onClick={() => void check(picked)}>{t("app.retry")}</button>} />
          )}
          {state.k === "done" && <Report r={state.report} stale={state.key !== key} onPick={(c) => void check(c)} onRetry={() => void check(picked)} />}
          {state.k !== "loading" && state.k !== "idle" && (
            <div className="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm">
              <p className="font-label text-label-md text-on-surface">{t("trust.otherWays")}</p>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {ways.map((w) => (
                  <Link key={w.href} href={w.href} onClick={keep} className="inline-flex items-center gap-gutter-xs rounded-lg border border-outline-variant bg-surface px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface">
                    <Sym name={w.icon} className="text-[16px] text-primary" />
                    {w.label}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Report({ r, stale, onPick, onRetry }: { r: TrustReport; stale: boolean; onPick: (c: TrustRequest["confirmed"]) => void; onRetry: () => void }) {
  const sourceName = (key: string) => {
    const s = r.used.find((u) => u.key === key);
    return s ? t(`trust.type_${s.type}`) : key;
  };
  const failed = r.sources.some((s) => s.status === "unavailable" || s.status === "rate_limited");
  const shown = r.fields.filter((f) => f.state !== "missing");
  const missing = r.fields.filter((f) => f.state === "missing");
  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center gap-gutter-xs">
        <Badge tone={r.identity.state === "exact_barcode" ? "success" : r.identity.state === "user_confirmed" ? "primary" : "warning"} icon={r.identity.state === "exact_barcode" ? "qr_code_2" : "person"}>
          {t(`trust.identity.${r.identity.state}`)}
        </Badge>
        {(stale || failed) && (
          <button type="button" className={SK.pillOutline} onClick={onRetry}>
            {t(stale ? "trust.recheck" : "app.retry")}
          </button>
        )}
      </div>
      {r.insufficientData && <Banner tone="warning" icon="error" title={t("trust.insufficientTitle")}>{t("trust.insufficientBody")}</Banner>}

      {r.offers.length > 0 && (
        <div className="flex flex-col gap-gutter-sm">
          <p className="font-headline text-title-md text-on-surface">{t("trust.isThis")}</p>
          <ul className="flex flex-col gap-gutter-sm">
            {r.offers.map((o) => (
              <li key={`${o.candidate.source}:${o.candidate.sourceId}`} className="flex items-center gap-gutter-sm">
                <ProductTile />
                <span className="min-w-0 flex-1">
                  <span className="block font-label text-label-md text-on-surface">{[o.candidate.brand, o.candidate.name].filter(Boolean).join(" ")}</span>
                  <span className="block font-body text-body-sm text-on-surface-variant">{[o.candidate.packText ?? (o.candidate.packQty ? `${o.candidate.packQty} ${o.candidate.packUnit}` : null), o.candidate.barcode, t(`trust.source.${o.candidate.source}`)].filter(Boolean).join(" · ")}</span>
                </span>
                <button type="button" className={`${SK.pillPrimary} shrink-0`} onClick={() => onPick({ source: o.candidate.source, sourceId: o.candidate.sourceId, barcode: o.candidate.barcode })}>
                  {t("trust.yes")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-gutter-xs">
        <p className="font-headline text-title-md text-on-surface">{t("trust.checked")}</p>
        <ul className="font-body text-body-sm text-on-surface">
          {r.sources.map((s) => (
            <li key={s.id} data-source={s.id} className="flex justify-between gap-gutter-sm">
              <span>{t(`trust.source.${s.id}`)}</span>
              <span className="text-on-surface-variant">{t(`trust.status.${s.status}`)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-gutter-sm">
            <span>{t("trust.official")}</span>
            <span className="text-on-surface-variant">{t("trust.officialNone")}</span>
          </li>
        </ul>
      </div>

      {r.used.length > 0 && (
        <ul className="flex flex-col gap-gutter-xs font-body text-body-sm text-on-surface-variant">
          {r.used.map((u) => (
            <li key={u.key}>
              <span className="text-on-surface">{t(`trust.type_${u.type}`)}</span>
              {" · "}
              {t(`trust.match.${u.match}`)}
              {u.name ? ` · ${u.name}` : ""}
              {day(u.retrievedAt) ? ` · ${t("trust.retrieved", { date: day(u.retrievedAt)! })}` : ""}
              {day(u.lastModified) ? ` · ${t("trust.changed", { date: day(u.lastModified)! })}` : ""}
            </li>
          ))}
        </ul>
      )}

      {shown.length > 0 && (
        <ul className="divide-y divide-outline-variant">
          {shown.map((f) => (
            <li key={f.field} data-field={f.field} className="py-gutter-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-lg text-on-surface">{fieldName(f.field)}</span>
                <Badge tone={TONE[f.state]}>{t(`trust.state.${f.state}`)}</Badge>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">{reasonText(f.reason)}</p>
              <dl className="font-body text-body-sm">
                {f.values.map((v) => (
                  <div key={v.sourceKey} className="flex justify-between gap-gutter-sm">
                    <dt className="text-on-surface-variant shrink-0">{sourceName(v.sourceKey)}</dt>
                    <dd className="text-right text-on-surface tabular-nums min-w-0 break-words">
                      {v.value === null ? t("stitchx.unavailable") : [v.value, v.unit, v.basis ? t(`basis.${v.basis === "per_serving" ? "per_serving_short" : v.basis}`) : null].filter(Boolean).join(" ")}
                      {v.original && <span className="block text-on-surface-variant">{t("trust.wasRead", { value: [v.original.value ?? t("stitchx.unavailable"), v.original.unit].filter(Boolean).join(" ") })}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("trust.missingList", { fields: missing.map((f) => fieldName(f.field)).join(", ") })}</p>}

      {r.notUsed.length > 0 && (
        <div className="flex flex-col gap-gutter-xs">
          <p className="font-label text-label-md text-on-surface">{t("trust.notUsed")}</p>
          <ul className="font-body text-body-sm text-on-surface-variant">
            {r.notUsed.map((o) => (
              <li key={`${o.candidate.source}:${o.candidate.sourceId}`}>
                {[o.candidate.brand, o.candidate.name].filter(Boolean).join(" ") || o.candidate.sourceId} — {reasonText(o.reasons[0] ?? "other")}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
