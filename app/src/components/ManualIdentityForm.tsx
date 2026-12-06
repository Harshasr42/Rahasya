"use client";
// "Tell us what the product is" — used when no source could identify it. What the user types stays their own words:
// it is never saved as a catalogue product and is never shown as source-matched.
import { useState } from "react";
import { Button, Sheet, TextField } from "@/components/ui";
import { ManualIdentityZ, type ManualIdentity } from "@/contracts/candidate";
import { t } from "@/lib/i18n";
import { cleanUserName } from "@/products/userNames";

export function ManualIdentityForm({ code, initialName = "", onSubmit, onClose }: { code: string | null; initialName?: string; onSubmit: (m: ManualIdentity) => void; onClose: () => void }) {
  const [name, setName] = useState(initialName);
  const [brand, setBrand] = useState("");
  const [variant, setVariant] = useState("");
  const [pack, setPack] = useState("");
  const [error, setError] = useState(false);
  const opt = (s: string) => cleanUserName(s) || null;
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = ManualIdentityZ.safeParse({ name: cleanUserName(name), brand: opt(brand), variant: opt(variant), packText: opt(pack) });
    if (!parsed.success) return setError(true);
    onSubmit(parsed.data);
  }
  return (
    <Sheet title={t("manualId.title")} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <p className="text-[15px] text-ink-2">{t("manualId.lead")}</p>
        {code && <p className="break-words text-[14px] font-bold text-ink-2">{t("identity.barcode", { code })}</p>}
        <TextField label={t("manualId.name")} value={name} onChange={(e) => (setName(e.target.value.slice(0, 80)), setError(false))} error={error ? t("manualId.nameRequired") : null} autoComplete="off" />
        <TextField label={t("manualId.brand")} value={brand} onChange={(e) => setBrand(e.target.value.slice(0, 80))} autoComplete="off" />
        <TextField label={t("manualId.variant")} value={variant} onChange={(e) => setVariant(e.target.value.slice(0, 80))} autoComplete="off" />
        <TextField label={t("manualId.pack")} hint={t("manualId.packHint")} value={pack} onChange={(e) => setPack(e.target.value.slice(0, 40))} autoComplete="off" />
        <Button type="submit" className="w-full">
          {t("manualId.continue")}
        </Button>
      </form>
    </Sheet>
  );
}
