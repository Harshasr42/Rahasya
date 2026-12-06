"use client";
// Profiles & consent sheet — doc 02 §3, doc 06 §4. Each adult agrees for themselves by typing their own name.
import { useState } from "react";
import { t } from "@/lib/i18n";
import { AttestationError, type FamilyStore, type ProfileItem } from "./family";
import { Alert, Button, Sheet } from "./ui";

const TARGET_NUTRIENTS = [
  ["total_sugars", "g"],
  ["added_sugars", "g"],
  ["sodium", "mg"],
  ["saturated_fat", "g"],
  ["energy", "kcal"],
] as const;

export function ProfilesSheet({ store, profiles, onChanged, onClose }: { store: FamilyStore; profiles: ProfileItem[]; onChanged: () => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [attesting, setAttesting] = useState<ProfileItem | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [targetFor, setTargetFor] = useState<string | null>(null);
  const [tNutrient, setTNutrient] = useState<(typeof TARGET_NUTRIENTS)[number][0]>("total_sugars");
  const [tValue, setTValue] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError(e instanceof AttestationError ? t("profiles.handOver", { name: attesting?.displayName ?? "" }) : t("app.errorGeneric"));
    }
  }

  const field = "mt-1 block min-h-11 w-full rounded-xl border border-line bg-surface px-2";
  return (
    <Sheet title={t("profiles.title")} onClose={onClose}>
      <p className="text-sm text-ink-2">{t("profiles.deviceNotice")}</p>
      {error && (
        <div className="mt-2">
          <Alert>{error}</Alert>
        </div>
      )}

      <ul className="mt-3 space-y-2">
        {profiles.map((p) => (
          <li key={p.id} className="rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold">{p.displayName}</div>
                {p.isIllustrative && <div className="text-xs text-ink-3">{t("profiles.illustrative")}</div>}
              </div>
              <span className="rounded-full border border-line-strong px-2 py-0.5 text-xs font-semibold">{t(`profiles.${p.consent === "granted" ? "consented" : p.consent}`)}</span>
            </div>

            {attesting?.id === p.id ? (
              <div className="mt-2 space-y-2 rounded-xl border border-line bg-accent-wash p-2">
                <p className="text-sm">{t("profiles.handOver", { name: p.displayName })}</p>
                <p className="font-semibold">{t("profiles.consentPrompt", { name: p.displayName, scopes: t("profiles.consentScopeFamilyLens") })}</p>
                <label className="block text-sm">
                  {t("profiles.name")}
                  <input className={field} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                </label>
                <p className="text-xs text-ink-3">{t("profiles.selfAttested")}</p>
                <div className="flex gap-2">
                  <Button
                    disabled={!typed.trim()}
                    onClick={() =>
                      run(async () => {
                        await store.consent(p.id, "grant", typed);
                        setAttesting(null);
                        setTyped("");
                      })
                    }
                  >
                    {t("profiles.agree")}
                  </Button>
                  <Button variant="ghost" onClick={() => setAttesting(null)}>
                    {t("scan.cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {p.consent !== "granted" ? (
                  <Button variant="secondary" onClick={() => setAttesting(p)}>
                    {t("profiles.agree")}
                  </Button>
                ) : (
                  <Button variant="secondary" onClick={() => run(() => store.consent(p.id, "withdraw", p.displayName))}>
                    {t("profiles.withdraw")}
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setTargetFor(targetFor === p.id ? null : p.id)}>
                  {t("profiles.target")}
                </Button>
                <Button variant="ghost" className="text-danger" onClick={() => setRemoving(p.id)}>
                  {t("profiles.remove")}
                </Button>
              </div>
            )}
            {removing === p.id && (
              <div role="alertdialog" aria-label={t("profiles.removeConfirm", { name: p.displayName })} className="mt-2 rounded-xl border border-danger bg-danger-wash p-2">
                <p className="text-sm font-bold">{t("profiles.removeConfirm", { name: p.displayName })}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      run(async () => {
                        await store.remove(p.id);
                        setRemoving(null);
                        if (targetFor === p.id) setTargetFor(null);
                      })
                    }
                  >
                    {t("profiles.removeYes")}
                  </Button>
                  <Button variant="ghost" onClick={() => setRemoving(null)}>
                    {t("scan.cancel")}
                  </Button>
                </div>
              </div>
            )}

            {targetFor === p.id && (
              <div className="mt-2 space-y-2">
                <p className="text-xs text-ink-3">{t("family.ownTarget")}</p>
                {p.targets.map((tg) => (
                  <div key={tg.nutrientId} className="flex items-center justify-between text-sm">
                    <span>
                      {t(`nutrient.${tg.nutrientId}`)}: {tg.value} {tg.unit} {t("profiles.perDay")}
                    </span>
                    <Button variant="ghost" onClick={() => run(() => store.removeTarget(p.id, tg.nutrientId))}>
                      ✕
                    </Button>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-2">
                  <select className={field} value={tNutrient} onChange={(e) => setTNutrient(e.target.value as typeof tNutrient)} aria-label={t("profiles.targetNutrient")}>
                    {TARGET_NUTRIENTS.map(([id, unit]) => (
                      <option key={id} value={id}>
                        {t(`nutrient.${id}`)} ({unit})
                      </option>
                    ))}
                  </select>
                  <input className={field} inputMode="decimal" placeholder={t("profiles.targetValue")} value={tValue} onChange={(e) => setTValue(e.target.value)} aria-label={t("profiles.targetValue")} />
                </div>
                <Button
                  variant="secondary"
                  disabled={!/^\d+(\.\d+)?$/.test(tValue) || Number(tValue) <= 0}
                  onClick={() =>
                    run(async () => {
                      await store.setTarget(p.id, tNutrient, tValue, TARGET_NUTRIENTS.find(([id]) => id === tNutrient)![1]);
                      setTValue("");
                    })
                  }
                >
                  {t("scan.save")}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-4 space-y-2">
        <label className="block text-sm">
          {t("profiles.name")}
          <input className={field} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <Button
          disabled={!name.trim()}
          onClick={() =>
            run(async () => {
              await store.add(name.trim(), false);
              setName("");
            })
          }
        >
          {t("profiles.add")}
        </Button>
      </div>
    </Sheet>
  );
}
