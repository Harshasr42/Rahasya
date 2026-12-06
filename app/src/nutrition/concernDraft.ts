// Rahasya Connect complaint draft (FINAL-BUILD-PLAN Phase 7). The draft may use ONLY the confirmed facts (the summary
// lines) and the user's own words. An AI draft passes the guard below or is replaced by the deterministic template.
// It is always editable, and it never says the complaint was submitted.
import Decimal from "decimal.js";

export interface DraftInput {
  /** "Label: value" lines from buildSummary (confirmed product fields + what the user typed). */
  facts: string[];
  /** The user's own description (also inside facts; passed separately so the draft can quote it). */
  userText: string;
  categoryLabel: string;
}
export type DraftReason = "too_long" | "invented_number" | "forbidden_wording" | "empty";

const numbersIn = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map((x) => new Decimal(x).toString());
/** Words a citizen draft must not contain: outcome promises, verdicts, threats, or a claim of submission. */
const FORBIDDEN = /\b(submitted|filed|registered|complaint number|reference number|guarantee[ds]?|will be (?:punished|fined|banned)|legal action|sue|lawsuit|criminal|poison(?:ous|ed)?|toxic|unsafe|dangerous|fraud(?:ulent)?|verified by|certified by)\b/i;
export const MAX_DRAFT = 1500;

export function guardDraft(text: string, input: DraftInput): { ok: true } | { ok: false; reason: DraftReason } {
  const s = text.trim();
  if (!s) return { ok: false, reason: "empty" };
  if (s.length > MAX_DRAFT) return { ok: false, reason: "too_long" };
  if (FORBIDDEN.test(s)) return { ok: false, reason: "forbidden_wording" };
  const allowed = new Set([...input.facts, input.userText, input.categoryLabel].flatMap(numbersIn));
  if (numbersIn(s).some((n) => !allowed.has(n))) return { ok: false, reason: "invented_number" };
  return { ok: true };
}

/** The deterministic draft: polite, factual, and only the given lines. */
export function templateDraft(input: DraftInput, notAvailable: string): string {
  const known = input.facts.filter((l) => !l.endsWith(`: ${notAvailable}`));
  return [
    "To the Food Safety Officer,",
    "",
    `I would like to raise a concern about a packaged food product (${input.categoryLabel.toLowerCase()}).`,
    "",
    ...known,
    "",
    "I have kept the packet and can share photos of the label, the batch number and the bill.",
    "Please look into this. Thank you.",
  ].join("\n");
}
