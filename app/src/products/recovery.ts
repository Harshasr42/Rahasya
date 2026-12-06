// What survives a failed or rejected identification, so the user never starts over: the barcode, the search words, the
// candidates they turned down and each provider's own outcome, and references (never bytes) to photos already taken.
// Kept in app state; plain JSON (no Blob/File). Not an identity: nothing here says what the product is.
import { z } from "zod";
import { PhotoSlotZ, type ProductEntry } from "@/contracts";
import { ProductCandidateZ, ProviderIdZ, ProviderStatusZ, type ProductCandidate } from "@/contracts/candidate";

export const RecoveryContextZ = z.object({
  barcode: z.string().regex(/^\d{4,14}$/).nullable(),
  query: z.string().max(60).nullable(),
  candidates: z.array(ProductCandidateZ).max(10),
  providers: z.array(z.object({ source: ProviderIdZ, status: ProviderStatusZ })).max(8),
  /** Photo session references of an earlier photo entry (in-memory session keys; the bytes are never stored here). */
  photoRefs: z.array(z.object({ slot: PhotoSlotZ, localRef: z.string().min(1).max(64) })).max(3),
  reason: z.enum(["no_match", "rejected", "unavailable", "insufficient"]),
  createdAt: z.iso.datetime(),
});
export type RecoveryContext = z.infer<typeof RecoveryContextZ>;

export function buildRecovery(a: {
  reason: RecoveryContext["reason"];
  barcode?: string | null;
  query?: string | null;
  candidates?: ProductCandidate[];
  providers?: RecoveryContext["providers"];
  entry?: ProductEntry | null;
  at?: string;
}): RecoveryContext | null {
  const photoRefs = a.entry?.method === "photo" ? a.entry.images.map((i) => ({ slot: i.slot, localRef: i.localRef })) : [];
  const r = RecoveryContextZ.safeParse({
    barcode: a.barcode ?? null,
    query: a.query?.trim() ? a.query.trim().slice(0, 60) : null,
    candidates: (a.candidates ?? []).slice(0, 10),
    providers: a.providers ?? [],
    photoRefs,
    reason: a.reason,
    createdAt: a.at ?? new Date().toISOString(),
  });
  return r.success ? r.data : null;
}
