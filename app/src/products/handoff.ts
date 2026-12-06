// The Phase 3 identity handoff, built from a discovery result and the user's decision. A self-contained snapshot: it
// holds the chosen candidate itself, not an index into a component's array. `confirmedBy` records HOW identity was
// settled (auto = exact barcode match, user = the user picked/confirmed, manual = typed by the user). None of these is a
// regulatory or nutritional verification.
import { IdentityHandoffZ, type ConfirmedBy, type IdentityHandoff, type ManualIdentity, type NutritionStatus } from "@/contracts/candidate";
import { canonicalGtin } from "./normalise";
import type { EntryView, IdentityBlock } from "./response";

export type { ConfirmedBy };
const now = () => new Date().toISOString();

export function buildHandoff(a: { identity: IdentityBlock; entry: EntryView; confirmedBy: ConfirmedBy; at?: string }): IdentityHandoff | null {
  const r = IdentityHandoffZ.safeParse({
    verdict: a.identity.verdict,
    reasons: a.identity.reasons.slice(0, 20),
    confirmedBy: a.confirmedBy,
    decidedAt: a.at ?? now(),
    scannedBarcode: a.identity.scannedCode,
    canonicalBarcode: a.identity.canonicalCode,
    candidate: a.entry.candidate,
    manual: null,
    nutrition: a.entry.nutrition,
    providers: a.identity.providers,
  });
  return r.success ? r.data : null;
}

/** The user typed the identity because no source could supply it. Never a catalogue record, never source-matched. */
export function buildManualHandoff(a: { scannedBarcode: string | null; manual: ManualIdentity; providers?: IdentityBlock["providers"]; nutrition?: NutritionStatus | null; at?: string }): IdentityHandoff | null {
  const r = IdentityHandoffZ.safeParse({
    verdict: "insufficient",
    reasons: ["entered_by_user"],
    confirmedBy: "manual",
    decidedAt: a.at ?? now(),
    scannedBarcode: a.scannedBarcode,
    canonicalBarcode: a.scannedBarcode ? canonicalGtin(a.scannedBarcode) : null,
    candidate: null,
    manual: a.manual,
    nutrition: a.nutrition ?? null,
    providers: a.providers ?? [],
  });
  return r.success ? r.data : null;
}
