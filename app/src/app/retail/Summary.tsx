"use client";
// "See summary": everything about nutrition, kept away from billing. The facts about each item, matching for lines read
// from a bill photo, the AI summary, the customer's QR and "Customer can't scan?". `edit` is null for a bill already paid.
import Link from "next/link";
import { useMemo, useState } from "react";
import { ScanBarcodeButton } from "@/components/BarcodeScanSheet";
import { BillInsights } from "@/components/BillInsights";
import { BillPhotoImport } from "@/components/BillPhotoImport";
import { BillQr } from "@/components/BillQr";
import { IconCheck } from "@/components/icons";
import { Button } from "@/components/ui";
import { WhoIsThisFor } from "@/components/WhoIsThisFor";
import { t } from "@/lib/i18n";
import { knownLabel } from "@/lib/productName";
import { keyOf, recordRecent, setSaved } from "@/lib/recents";
import { checkSanity } from "@/nutrition/sanity";
import { confirmedBy, isBillLine, isLoose, type Line, type Lookup, type RecordSource } from "@/retail/basket";
import { candidateLabel, type MatchCandidate } from "@/retail/billIdentify";
import { atAGlance, glanceText, isConfirmed, itemCard } from "@/retail/billView";
import type { Counter } from "@/retail/useBill";
import { Consent } from "./Consent";

const SRC_KEY: Record<RecordSource, string> = { open_food_facts: "retail.src.off", catalogue: "retail.src.catalogue", community: "retail.src.community", sample: "retail.src.sample" };
const VALUES_KEY: Record<RecordSource, string> = { open_food_facts: "retail.r.valuesOff", catalogue: "retail.r.valuesCatalogue", community: "retail.r.valuesCommunity", sample: "retail.r.valuesSample" };
const NUTRIENT_SHORT: Record<string, string> = { energy: "Energy", total_sugars: "Sugar", sodium: "Sodium", saturated_fat: "Sat. fat", protein: "Protein" };

type Edit = Pick<Counter, "addFromBill" | "confirmCandidate" | "link" | "setLookup">;

export function Summary({ lines, sample, store, edit, onShared }: { lines: Line[]; sample: boolean; store: string; edit: Edit | null; onShared: () => void }) {
  const cards = useMemo(() => lines.map((l) => itemCard(l)), [lines]);
  const glance = useMemo(() => atAGlance(lines), [lines]);
  const confirmedCount = lines.filter(isConfirmed).length;
  const [familyFor, setFamilyFor] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [consent, setConsent] = useState<"closed" | "open" | "opened">("closed");

  /** Confirmed lines only, on this device (recents + star). */
  function saveProducts() {
    let n = 0;
    for (const l of lines) {
      if (!isConfirmed(l) || l.lookup.k !== "nutrition") continue;
      const p = l.lookup.product;
      const entry = l.lookup.ref ? { kind: "catalogue" as const, ref: l.lookup.ref } : { kind: "barcode" as const, ref: p.barcode ?? l.barcode };
      if (recordRecent({ ...entry, label: knownLabel(p) || l.manualName || entry.ref, checkedAt: p.retrievedAt ?? null, sample: l.lookup.source === "sample" }) && setSaved(keyOf(entry), true)) n++;
    }
    setSavedNote(t("retail.r.savedN", { n }));
  }

  return (
    <section>
      <h2 className="text-2xl font-semibold">{t("retail.summaryTitle")}</h2>
      {lines.length === 0 ? (
        <p className="mt-1 text-ink-2">{t("retail.c.summaryEmpty")}</p>
      ) : (
        <>
          <p className="mt-1 text-lg">{t("retail.summaryCounts", { total: lines.length, ok: confirmedCount, check: lines.length - confirmedCount })}</p>
          <p className="mt-1 text-[14px] text-ink-2">{t("retail.summaryNote")}</p>
        </>
      )}
      {edit && <BillPhotoImport onAdd={edit.addFromBill} />}
      {glance.length > 0 && (
        <section aria-labelledby="glance-h" className="mt-3 rounded-2xl border border-line bg-surface p-3">
          <h2 id="glance-h" className="font-extrabold">
            {t("retail.r.glanceTitle")}
          </h2>
          <ul className="mt-1 space-y-1 text-[14px]">
            {glance.map((g) => (
              <li key={`${g.nutrientId}-${g.basis}`}>{glanceText(g)}</li>
            ))}
          </ul>
        </section>
      )}
      <ul className="mt-3 space-y-2">
        {cards.map((card, i) => {
          const l = lines[i];
          const lk = l.lookup;
          return (
            <li key={l.id} className="rise rounded-[20px] border border-line bg-surface p-3" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-2">
                <div className="font-extrabold">
                  {card.name}
                  <span className="font-normal text-ink-2"> · {card.purchase}</span>
                </div>
                <StatusChip lookup={lk} />
              </div>
              {lk.k === "nutrition" && card.confirmedBy ? (
                <>
                  <p className="mt-1 text-[12px] text-ink-2">
                    {t(card.confirmedBy === "user" ? "retail.r.matchedByYou" : "retail.r.matchedByBarcode")} · {t(VALUES_KEY[lk.source])}
                  </p>
                  {checkSanity(lk.nutrients, lk.ingredients ?? null).state === "suspicious" && <p className="mt-1 text-[13px] font-bold text-danger">{t("retail.suspicious")}</p>}
                  <div className="mt-2 grid grid-cols-5 gap-1 text-center">
                    {card.per100.map((r) => (
                      <div key={r.nutrientId} className="rounded-lg bg-muted px-1 py-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-[0.04em] text-ink-3">{NUTRIENT_SHORT[r.nutrientId]}</div>
                        <div className="num text-[15px] font-extrabold">{r.display ?? "—"}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-1 text-[12px] text-ink-3">{t("retail.per100", { unit: card.basisUnit ?? "g" })}</div>
                  {"blocked" in card.whole ? (
                    <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.cantWhole", { reason: t(`reason.${card.whole.blocked}`) })}</p>
                  ) : (
                    <p className="mt-1 text-[13px]">
                      <span className="font-bold">{t("retail.r.wholeTitle")}:</span>{" "}
                      {card.whole
                        .filter((w) => w.display)
                        .map((w) => `${NUTRIENT_SHORT[w.nutrientId]} ${w.display}`)
                        .join(" · ")}
                    </p>
                  )}
                  {card.per100.some((r) => !r.display) && (
                    <p className="mt-1 text-[12px] text-ink-3">
                      {t("retail.r.notOnRecord", { list: card.per100.filter((r) => !r.display).map((r) => NUTRIENT_SHORT[r.nutrientId]).join(", ") })}{" "}
                      <Link href={l.barcode && !sample ? `/scan?barcode=${encodeURIComponent(l.barcode)}` : "/scan"} className="font-bold text-primary-ink underline">
                        {t("retail.r.photoLabel")}
                      </Link>
                    </p>
                  )}
                  <button type="button" aria-expanded={familyFor === l.id} onClick={() => setFamilyFor(familyFor === l.id ? null : l.id)} className="pressable mt-2 min-h-11 font-bold text-primary-ink underline">
                    {t(familyFor === l.id ? "retail.r.hideFamily" : "retail.r.checkFamily")}
                  </button>
                  {familyFor === l.id && (
                    <WhoIsThisFor records={lk.nutrients} productLabel={card.name} productRef={lk.ref ? `cat:${lk.ref}` : (lk.product.barcode ?? l.barcode)} sourceLabel={t(SRC_KEY[lk.source])} sample={card.source === "sample"} />
                  )}
                </>
              ) : (
                <p className="mt-1 text-[14px] text-ink-2">
                  {t(lk.k === "loose" ? "retail.r.looseNote" : lk.k === "identified_no_record" ? "retail.r.noRecord" : lk.k === "match" && lk.status === "not_food" ? "retail.r.notFood" : lk.k === "match" ? "retail.r.notConfirmed" : "retail.unavailableLine")}
                </p>
              )}
              {!sample && l.barcode && ["unidentified", "no_nutrition", "identified_no_record", "failed"].includes(lk.k) && (
                <Link href={`/barcode?code=${encodeURIComponent(l.barcode)}`} className="inline-flex min-h-11 items-center font-bold text-primary-ink underline">
                  {t("retail.r.photoLabel")}
                  <span className="sr-only">: {card.name}</span>
                </Link>
              )}
              {edit && l.bill && !isLoose(l) && <Matching line={l} edit={edit} />}
            </li>
          );
        })}
      </ul>
      {confirmedCount > 0 && (
        <div className="mt-3">
          <Button variant="secondary" onClick={saveProducts}>
            {t("retail.r.save")}
          </Button>
          {savedNote && (
            <p role="status" className="mt-1 text-[13px]">
              {savedNote}
            </p>
          )}
        </div>
      )}
      {lines.length > 0 && (
        <>
          <BillInsights lines={lines} sample={sample} store={store} />
          <BillQr lines={lines} sample={sample} store={store} />
          {consent === "closed" ? (
            <Button className="mt-4 w-full" variant="secondary" onClick={() => setConsent("open")}>
              {t("retail.handToCustomer")}
            </Button>
          ) : (
            <Consent
              store={store}
              lines={lines}
              opened={consent === "opened"}
              onCancel={() => setConsent("closed")}
              onOpened={() => {
                onShared();
                setConsent("opened");
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

/** A line read from a bill photo: say what it is. Nothing is used before the user's answer. */
function Matching({ line: l, edit }: { line: Line; edit: Edit }) {
  const [bad, setBad] = useState(false);
  const link = (raw: string) => setBad(!edit.link(l, raw));
  const lk = l.lookup;
  const stuck = lk.k === "unidentified" || lk.k === "no_nutrition" || lk.k === "failed" || lk.k === "identified_no_record" || (lk.k === "match" && lk.status === "unidentified");
  return (
    <>
      {l.bill?.suggestedName && confirmedBy(l) === null && <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.ourReading", { name: l.bill.suggestedName })}</p>}
      {lk.k === "match" && <MatchPanel lookup={lk} name={l.manualName ?? ""} onYes={(c) => edit.confirmCandidate(l, c)} onNo={() => edit.setLookup(l.id, { k: "match", status: "unidentified", candidates: [] })} />}
      {l.manualName && stuck && (
        <form
          className="mt-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            link(String(new FormData(e.currentTarget).get("code") ?? ""));
          }}
        >
          <p className="text-[13px] text-ink-2">{t(isBillLine(l) ? "retail.billNoMatch" : "retail.tryBarcode")}</p>
          <div className="mt-1 flex gap-1.5">
            <input name="code" inputMode="numeric" aria-label={t("retail.linkBarcodeFor", { name: l.manualName })} placeholder={t("retail.scanLabel")} className="min-h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-bg px-2 text-[14px]" />
            <button type="submit" className="pressable min-h-11 rounded-lg border border-line-strong px-2 text-[13px] font-bold">
              {t("retail.linkBarcode")}
            </button>
          </div>
          <ScanBarcodeButton className="mt-1.5 min-h-11" label={t("retail.scanWithCamera")} onCode={link} />
          {bad && (
            <p role="alert" className="mt-1 text-[13px] font-bold text-danger">
              {t("barcode.invalid")}
            </p>
          )}
        </form>
      )}
      {lk.k === "match" && lk.status === "unidentified" && <UnidentifiedActions name={l.manualName ?? ""} onLoose={() => edit.setLookup(l.id, { k: "loose" })} />}
    </>
  );
}

function StatusChip({ lookup }: { lookup: Lookup }) {
  const map: Record<Lookup["k"], { cls: string; key: string }> = {
    pending: { cls: "border-ink-3 text-ink-2 animate-pulse", key: "retail.status.pending" },
    nutrition: { cls: "border-primary bg-primary-wash text-on-success-container", key: "retail.status.nutrition" },
    no_nutrition: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.no_nutrition" },
    unidentified: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.unidentified" },
    failed: { cls: "border-primary bg-accent-wash text-ink", key: "retail.status.failed" },
    match: { cls: "border-primary bg-accent-wash text-ink", key: "retail.status.match" },
    identified_no_record: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.identified_no_record" },
    loose: { cls: "border-ink-3 text-ink-2", key: "retail.status.loose" },
  };
  const matchKey = lookup.k === "match" ? { pending_retry: "retail.status.pending", unidentified: "retail.status.unidentified", not_food: "retail.status.not_food", suggested: null, choose: null }[lookup.status] : null;
  const m = matchKey ? { ...map[lookup.k], key: matchKey } : map[lookup.k];
  const src = lookup.k === "nutrition" ? t(SRC_KEY[lookup.source]) : null;
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${m.cls}`}>
      {lookup.k === "nutrition" && <IconCheck size={11} />}
      {t(m.key)}
      {src && ` · ${src}`}
      {lookup.k === "failed" && ` · ${t(`retail.fail.${lookup.reason}`)}`}
    </span>
  );
}

/** Bill line → candidates. Nothing about a candidate is shown as fact or used until the user taps Yes. */
function UnidentifiedActions({ name, onLoose }: { name: string; onLoose: () => void }) {
  return (
    <div className="mt-1 flex flex-wrap gap-x-4 text-[13px]">
      <Link href={`/search?q=${encodeURIComponent(name)}`} className="inline-flex min-h-11 items-center font-bold text-primary-ink underline">
        {t("retail.r.search")}
      </Link>
      <button type="button" onClick={onLoose} className="min-h-11 font-bold text-primary-ink underline">
        {t("retail.r.loose")}
      </button>
    </div>
  );
}

function MatchPanel({ lookup, name, onYes, onNo }: { lookup: Extract<Lookup, { k: "match" }>; name: string; onYes: (c: MatchCandidate) => void; onNo: () => void }) {
  if (lookup.status === "pending_retry") return <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.busy")}</p>;
  if (lookup.status === "not_food") return <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.notFood")}</p>;
  if (lookup.status === "unidentified") return null; // explained by the barcode form below, then UnidentifiedActions
  const [first] = lookup.candidates;
  return (
    <div className="mt-1.5 rounded-xl border border-line bg-bg p-2 text-[14px]" role="group" aria-label={t("retail.r.matchFor", { name })}>
      {lookup.status === "suggested" && first ? (
        <>
          <p className="font-bold">{t("retail.r.isThis", { name: candidateLabel(first) })}</p>
          <div className="mt-1 flex gap-2">
            <button type="button" onClick={() => onYes(first)} className="pressable min-h-11 rounded-lg border border-primary bg-primary px-3 font-bold text-on-primary">
              {t("retail.r.yes")}
            </button>
            <button type="button" onClick={onNo} className="pressable min-h-11 rounded-lg border border-line-strong px-3 font-bold">
              {t("retail.r.notThis")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="font-bold">{t("retail.r.whichOne")}</p>
          <div className="mt-1 flex flex-col gap-1.5">
            {lookup.candidates.map((c) => (
              <button key={c.catalogueId ?? c.barcode} type="button" onClick={() => onYes(c)} className="pressable min-h-11 rounded-lg border border-line-strong px-3 py-2 text-left font-bold">
                {candidateLabel(c)}
              </button>
            ))}
            <button type="button" onClick={onNo} className="pressable min-h-11 rounded-lg px-3 text-left font-bold text-ink-2 underline">
              {t("retail.r.noneOfThese")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
