"use client";
// Profile + consent access for live (server, RLS + set_consent) and sample (fixture) households.
import { api } from "@/lib/browser";
import type { AppData, SampleProfile } from "./AppState";

export interface ProfileItem {
  id: string;
  displayName: string;
  isIllustrative: boolean;
  consent: "granted" | "withdrawn" | "pending";
  targets: SampleProfile["targets"];
}

export interface FamilyStore {
  list(): Promise<ProfileItem[]>;
  add(displayName: string, illustrative: boolean): Promise<void>;
  consent(id: string, action: "grant" | "withdraw", attestedName: string): Promise<void>;
  setTarget(id: string, nutrientId: string, value: string, unit: string): Promise<void>;
  removeTarget(id: string, nutrientId: string): Promise<void>;
  /** Remove a family member and everything attached to them (consent, targets). */
  remove(id: string): Promise<void>;
}

export class AttestationError extends Error {}

export function liveFamily(): FamilyStore {
  return {
    async list() {
      const r = await api<{ profiles: { id: string; displayName: string; isIllustrative: boolean; consent: { family_lens: ProfileItem["consent"] }; targets: ProfileItem["targets"] }[] }>("/api/profiles");
      return r.profiles.map((p) => ({ id: p.id, displayName: p.displayName, isIllustrative: p.isIllustrative, consent: p.consent.family_lens, targets: p.targets }));
    },
    async add(displayName, isIllustrative) {
      await api("/api/profiles", { method: "POST", body: JSON.stringify({ displayName, isIllustrative }) });
    },
    async consent(profileId, action, attestedName) {
      try {
        await api("/api/consents", { method: "POST", body: JSON.stringify({ profileId, scope: "family_lens", action, attestation: true, attestedName }) });
      } catch (e) {
        if ((e as { code?: string }).code === "attestation_mismatch") throw new AttestationError();
        throw e;
      }
    },
    async setTarget(profileId, nutrientId, value, unit) {
      await api("/api/targets", { method: "POST", body: JSON.stringify({ profileId, nutrientId, value, unit, timeBasis: "per_day" }) });
    },
    async removeTarget(profileId, nutrientId) {
      await api(`/api/targets?profileId=${encodeURIComponent(profileId)}&nutrientId=${encodeURIComponent(nutrientId)}`, { method: "DELETE" });
    },
    async remove(profileId) {
      await api(`/api/profiles?id=${encodeURIComponent(profileId)}`, { method: "DELETE" });
    },
  };
}

/** Sample household for fixture mode: same attestation rule, held in session state only. */
export function sampleFamily(data: AppData, update: (f: (d: AppData) => Partial<AppData>) => void): FamilyStore {
  const set = (fn: (ps: SampleProfile[]) => SampleProfile[]) => update((d) => ({ sampleProfiles: fn(d.sampleProfiles) }));
  return {
    async list() {
      return data.sampleProfiles.map((p) => ({ ...p, isIllustrative: true }));
    },
    async add(displayName) {
      set((ps) => [...ps, { id: `sample-${crypto.randomUUID()}`, displayName, consent: "pending", targets: [] }]);
    },
    async consent(id, action, attestedName) {
      const p = data.sampleProfiles.find((x) => x.id === id);
      if (!p) return;
      if (action === "grant" && attestedName.trim().toLowerCase() !== p.displayName.trim().toLowerCase()) throw new AttestationError();
      set((ps) => ps.map((x) => (x.id === id ? { ...x, consent: action === "grant" ? "granted" : "withdrawn" } : x)));
    },
    async setTarget(id, nutrientId, value, unit) {
      set((ps) =>
        ps.map((x) =>
          x.id === id ? { ...x, targets: [...x.targets.filter((t) => t.nutrientId !== nutrientId), { nutrientId, value, unit, timeBasis: "per_day", origin: "user_target" }] } : x,
        ),
      );
    },
    async removeTarget(id, nutrientId) {
      set((ps) => ps.map((x) => (x.id === id ? { ...x, targets: x.targets.filter((t) => t.nutrientId !== nutrientId) } : x)));
    },
    async remove(id) {
      set((ps) => ps.filter((x) => x.id !== id));
    },
  };
}
