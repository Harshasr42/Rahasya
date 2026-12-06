"use client";
// Privacy and data: what is kept on this device, export it as JSON, or delete all family data (with confirmation).
import { useState } from "react";
import { Button, Card, ConfirmDialog, Header, Page, Toast } from "@/components/ui";
import { t, tList } from "@/lib/i18n";
import { deleteAllFamily, exportFamily, liveMembers, useFamily } from "@/family/store";

export function PrivacyScreen() {
  const fam = useFamily();
  const [confirm, setConfirm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const members = liveMembers(fam).length;
  const entries = fam.entries.filter((e) => !e.deletedAt).length;

  function download() {
    const blob = new Blob([exportFamily()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rahasya-family-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <>
      <Header sample={false} back={{ href: "/more", label: t("tabs.more") }} />
      <Page>
        <h1 className="text-[1.75rem] font-extrabold leading-tight">{t("privacy.title")}</h1>
        <p className="mt-1 text-ink-2">{t("privacy.lead")}</p>
        <Card as="section" className="mt-5">
          <h2 className="text-lg font-extrabold">{t("privacy.onDevice")}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{t("privacy.counts", { members, entries })}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink-2">
            {tList("privacy.rules").map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={download} disabled={!fam.ready}>
              {t("privacy.export")}
            </Button>
            <Button variant="danger" onClick={() => setConfirm(true)} disabled={!fam.ready || (members === 0 && entries === 0)}>
              {t("privacy.deleteAll")}
            </Button>
          </div>
          <p className="mt-3 text-[14px] text-ink-3">{t("privacy.sync")}</p>
        </Card>
      </Page>
      {confirm && (
        <ConfirmDialog
          destructive
          title={t("privacy.deleteTitle")}
          body={t("privacy.deleteBody")}
          confirmLabel={t("privacy.deleteConfirm")}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            await deleteAllFamily();
            setConfirm(false);
            setToast(t("privacy.deleted"));
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
