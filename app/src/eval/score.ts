// T5 scoring. Pure and offline: it reads stored model outputs, runs them through the app's own mapping and allergen code
// (what a user would see), and compares with the gold set. Release gate (TRUST-FAMILY-PLAN T5): 0 invented values,
// ≥ 95 % exact match on core nutrients, ≥ 98 % allergen recall, on ≥ 30 packets.
import Decimal from "decimal.js";
import { ExtractionToolOutputZ, type PackText } from "@/contracts";
import { alertText, mapExtraction } from "@/nutrition/extraction";
import { allergenAlerts } from "@/nutrition/labelIntel";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import type { TruthPacket } from "./truth";

/** The eval's own "core" set (the main table rows); a choice for this report, not a regulatory list. */
export const CORE: readonly NutrientId[] = ["energy", "protein", "carbohydrate", "total_sugars", "added_sugars", "total_fat", "saturated_fat", "trans_fat", "sodium"];
export const GATE = { minPackets: 30, coreExact: 0.95, allergenRecall: 0.98, invented: 0 } as const;

/** One stored model call (testdata/labels/runs/<run>/<id>.json). Never holds image bytes. */
export type StoredCall = { id: string; ms: number } & ({ ok: true; model: string; output: unknown } | { ok: false; reason: string });

export interface PacketScore {
  id: string;
  status: "ok" | "retake" | "failed" | "invalid_output";
  core: { exact: number; total: number };
  all: { exact: number; total: number };
  /** Printed row read with a different value (same nutrient, column and unit). */
  wrong: string[];
  /** Printed row with no value in the same column and unit (not read, unreadable, retake, other unit). */
  missed: string[];
  /** A value the app would show that is not on the label in that column and unit. Gate: none. */
  invented: string[];
  allergens: { truth: number; found: number; missed: string[]; extra: string[] };
  vegMark: { truth: string; read: string | null };
  claims: { truth: number; found: number; missed: string[]; extra: string[] };
}

const label = (n: { nutrient_id: string; basis: string | null; value: string | null; unit: string | null }) =>
  `${n.nutrient_id} ${n.basis ?? "no column"}: ${n.value ?? "—"} ${n.unit ?? ""}`.trim();
const normClaim = (s: string) => s.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();

export function scorePacket(truth: TruthPacket, call: StoredCall): PacketScore {
  const score: PacketScore = {
    id: truth.id,
    status: "ok",
    core: { exact: 0, total: truth.nutrients.filter((n) => CORE.includes(n.nutrient_id)).length },
    all: { exact: 0, total: truth.nutrients.length },
    wrong: [],
    missed: [],
    invented: [],
    allergens: { truth: new Set([...truth.allergens.present, ...truth.allergens.may_contain]).size, found: 0, missed: [], extra: [] },
    vegMark: { truth: truth.veg_mark, read: null },
    claims: { truth: truth.claims.length, found: 0, missed: [], extra: [] },
  };
  let records: NutrientRecord[] = [];
  let pack: PackText | null = null;
  if (!call.ok) score.status = "failed";
  else {
    const parsed = ExtractionToolOutputZ.safeParse(call.output);
    if (!parsed.success) score.status = "invalid_output";
    else {
      const mapped = mapExtraction(parsed.data, truth.id, "1970-01-01T00:00:00.000Z");
      if (mapped.status === "retake") score.status = "retake";
      else {
        records = mapped.nutrients;
        pack = mapped.pack ?? null;
      }
    }
  }

  const shown = records.filter((r) => r.declaredValue !== null);
  for (const t of truth.nutrients) {
    const same = shown.filter((r) => r.nutrientId === t.nutrient_id && r.basis === t.basis && r.declaredUnit === t.unit);
    if (same.some((r) => new Decimal(r.declaredValue!).equals(t.value))) {
      score.all.exact++;
      if (CORE.includes(t.nutrient_id)) score.core.exact++;
    } else if (same.length) score.wrong.push(`${label(t)} (read ${same.map((r) => r.declaredValue).join(" / ")})`);
    else score.missed.push(label(t));
  }
  for (const r of shown) {
    const onLabel = truth.nutrients.some((t) => t.nutrient_id === r.nutrientId && (r.basis === null || t.basis === r.basis) && t.unit === r.declaredUnit);
    if (!onLabel) score.invented.push(label({ nutrient_id: r.nutrientId, basis: r.basis, value: r.declaredValue, unit: r.declaredUnit }));
  }

  // Allergens through the app's pipeline: a group counts as found when the app says present OR may contain.
  const want = new Set([...truth.allergens.present, ...truth.allergens.may_contain]);
  const got = new Set(allergenAlerts({ ingredients: alertText(pack) }).filter((a) => a.state === "present" || a.state === "may_contain").map((a) => a.id));
  for (const id of want) {
    if (got.has(id)) score.allergens.found++;
    else score.allergens.missed.push(id);
  }
  score.allergens.extra = [...got].filter((id) => !want.has(id));

  score.vegMark.read = pack?.vegMark ?? null;
  const read = new Set((pack?.claims ?? []).map(normClaim));
  const truthClaims = new Set(truth.claims.map(normClaim));
  for (const c of truth.claims) {
    if (read.has(normClaim(c))) score.claims.found++;
    else score.claims.missed.push(c);
  }
  score.claims.extra = (pack?.claims ?? []).filter((c) => !truthClaims.has(normClaim(c)));
  return score;
}

export interface Ratio {
  n: number;
  d: number;
  /** null when there is nothing to measure: the gate then fails (no evidence is not a pass). */
  rate: number | null;
}
const ratio = (n: number, d: number): Ratio => ({ n, d, rate: d ? n / d : null });

export interface EvalSummary {
  packets: number;
  byStatus: Record<PacketScore["status"], number>;
  coreExact: Ratio;
  allExact: Ratio;
  allergenRecall: Ratio;
  claimRecall: Ratio;
  vegMark: Ratio;
  invented: number;
  wrong: number;
  gate: { packets: boolean; invented: boolean; coreExact: boolean; allergenRecall: boolean; pass: boolean };
}

export function summarize(scores: PacketScore[]): EvalSummary {
  const sum = (f: (s: PacketScore) => number) => scores.reduce((a, s) => a + f(s), 0);
  const byStatus = { ok: 0, retake: 0, failed: 0, invalid_output: 0 };
  for (const s of scores) byStatus[s.status]++;
  const coreExact = ratio(sum((s) => s.core.exact), sum((s) => s.core.total));
  const allergenRecall = ratio(sum((s) => s.allergens.found), sum((s) => s.allergens.truth));
  const invented = sum((s) => s.invented.length);
  const gate = {
    packets: scores.length >= GATE.minPackets,
    invented: invented <= GATE.invented,
    coreExact: coreExact.rate !== null && coreExact.rate >= GATE.coreExact,
    // A gold set with no allergens at all cannot show recall: fail rather than pass on no evidence.
    allergenRecall: allergenRecall.rate !== null && allergenRecall.rate >= GATE.allergenRecall,
    pass: false,
  };
  gate.pass = gate.packets && gate.invented && gate.coreExact && gate.allergenRecall;
  return {
    packets: scores.length,
    byStatus,
    coreExact,
    allExact: ratio(sum((s) => s.all.exact), sum((s) => s.all.total)),
    allergenRecall,
    claimRecall: ratio(sum((s) => s.claims.found), sum((s) => s.claims.truth)),
    vegMark: ratio(scores.filter((s) => s.vegMark.read === s.vegMark.truth).length, scores.length),
    invented,
    wrong: sum((s) => s.wrong.length),
    gate,
  };
}

export interface RunMeta {
  runId: string;
  provider: string;
  model: string;
  promptVersion: string;
  promptHash: string;
  calls: number;
}

const pct = (r: Ratio) => (r.rate === null ? "n/a" : `${(r.rate * 100).toFixed(1)} % (${r.n}/${r.d})`);
const mark = (ok: boolean) => (ok ? "PASS" : "FAIL");

/** docs/EXTRACTION-ACCURACY.md. Lists every failure by packet so each can be checked against the photo. */
export function renderReport(meta: RunMeta, s: EvalSummary, scores: PacketScore[]): string {
  const lines = [
    "# Extraction accuracy (T5)",
    "",
    `Run \`${meta.runId}\` · provider ${meta.provider} · model ${meta.model} · prompt ${meta.promptVersion} (${meta.promptHash}) · ${meta.calls} model calls · ${s.packets} packets`,
    `Status: ${s.byStatus.ok} read, ${s.byStatus.retake} retake, ${s.byStatus.failed} failed, ${s.byStatus.invalid_output} invalid output.`,
    "Scored offline on the stored outputs through the app's own mapping (illegible values dropped) and allergen code.",
    "",
    `## Release gate: ${mark(s.gate.pass)}`,
    "| Check | Result | Gate | |",
    "|---|---|---|---|",
    `| Packets | ${s.packets} | ≥ ${GATE.minPackets} | ${mark(s.gate.packets)} |`,
    `| Invented values | ${s.invented} | ${GATE.invented} | ${mark(s.gate.invented)} |`,
    `| Exact match, core nutrients | ${pct(s.coreExact)} | ≥ ${GATE.coreExact * 100} % | ${mark(s.gate.coreExact)} |`,
    `| Allergen recall | ${pct(s.allergenRecall)} | ≥ ${GATE.allergenRecall * 100} % | ${mark(s.gate.allergenRecall)} |`,
    "",
    "## Also measured (not gated)",
    `- Exact match, all printed rows: ${pct(s.allExact)}; wrong values: ${s.wrong}`,
    `- Claim recall: ${pct(s.claimRecall)}`,
    `- Veg mark read correctly: ${pct(s.vegMark)}`,
    "",
    "## Definitions",
    `- Core nutrients (this report's choice): ${CORE.join(", ")}.`,
    "- Exact match: the app shows the printed value (equal as a decimal) in the same column and unit.",
    "- Invented: the app shows a value in a column and unit where the label prints none.",
    "- Allergen recall: groups in the gold set that the app marks present or may contain, over all gold groups.",
    "",
    "## By packet (only packets with a problem)",
  ];
  const bad = scores.filter((p) => p.status !== "ok" || p.wrong.length || p.missed.length || p.invented.length || p.allergens.missed.length || p.allergens.extra.length);
  if (!bad.length) lines.push("None.");
  for (const p of bad) {
    lines.push(`### ${p.id} (${p.status})`);
    if (p.invented.length) lines.push(`- Invented: ${p.invented.join("; ")}`);
    if (p.wrong.length) lines.push(`- Wrong: ${p.wrong.join("; ")}`);
    if (p.missed.length) lines.push(`- Missed: ${p.missed.join("; ")}`);
    if (p.allergens.missed.length) lines.push(`- Allergens missed: ${p.allergens.missed.join(", ")}`);
    if (p.allergens.extra.length) lines.push(`- Allergens flagged but not in the gold set: ${p.allergens.extra.join(", ")}`);
  }
  return lines.join("\n") + "\n";
}
