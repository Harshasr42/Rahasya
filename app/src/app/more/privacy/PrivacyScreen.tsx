"use client";
// Privacy and data: what is stored where, how it is used, export it, or delete it (with confirmation).
import { useState } from "react";
import { Button, Card, ConfirmDialog, Header, Page } from "@/components/ui";
import { Banner } from "@/components/stitchKit";
import { INITIAL, useApp } from "@/components/AppState";
import { t, tList } from "@/lib/i18n";
import { liveMembers, useFamily } from "@/family/store";
import { useRecents } from "@/lib/recents";
import { deleteEverything, exportAll } from "@/privacy/data";
import { saveFile } from "@/lib/saveFile";

type Notice = { tone: "success" | "error"; title: string } | null;

function Block({ title, items }: { title: string; items: string[] }) {
  return (
    <Card as="section">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink-2">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </Card>
  );
}

export function PrivacyScreen() {
  const fam = useFamily();
  const recents = useRecents();
  const { update } = useApp();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const members = liveMembers(fam).length;
  const entries = fam.entries.filter((e) => !e.deletedAt).length;

  async function download() {
    setBusy(true);
    try {
      const r = await exportAll();
      const ok = await saveFile(`rahasya-data-${new Date().toISOString().slice(0, 10)}.json`, new Blob([r.json], { type: "application/json" }));
      setNotice(!ok ? { tone: "error", title: t("privacy.exportFailed") } : r.server === "failed" ? { tone: "error", title: t("privacy.exportNoServer") } : { tone: "success", title: t("privacy.exported") });
    } catch {
      setNotice({ tone: "error", title: t("privacy.exportFailed") });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    const r = await deleteEverything();
    update(INITIAL);
    setConfirm(false);
    setBusy(false);
    setNotice(r.server === "failed" ? { tone: "error", title: t("privacy.deleteServerFailed") } : !r.device ? { tone: "error", title: t("privacy.deleteDeviceFailed") } : { tone: "success", title: t("privacy.deleted") });
  }

  return (
    <>
      <Header sample={false} back={{ href: "/more", label: t("tabs.more") }} />
      <Page>
        <div>
          <h1 className="text-[2rem] font-semibold leading-tight">{t("privacy.title")}</h1>
          <p className="mt-1 text-ink-2">{t("privacy.lead")}</p>
        </div>
        {notice && <Banner tone={notice.tone} icon={notice.tone === "success" ? "check_circle" : "error"} title={notice.title} />}
        <p className="text-[15px] text-ink-2" data-counts>
          {t("privacy.counts", { members, entries })} · {t("privacy.recentCount", { n: recents.length })}
        </p>
        <Block title={t("privacy.onDevice")} items={tList("privacy.deviceRules")} />
        <Block title={t("privacy.onServer")} items={tList("privacy.serverRules")} />
        <Block title={t("privacy.leaves")} items={tList("privacy.leavesRules")} />
        <Card as="section">
          <h2 className="text-lg font-semibold">{t("privacy.controls")}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{t("privacy.controlsNote")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void download()} disabled={!fam.ready || busy}>
              {t("privacy.export")}
            </Button>
            <Button variant="danger" onClick={() => setConfirm(true)} disabled={!fam.ready || busy}>
              {t("privacy.deleteAll")}
            </Button>
          </div>
        </Card>
      </Page>
      {confirm && <ConfirmDialog destructive title={t("privacy.deleteTitle")} body={t("privacy.deleteBody")} confirmLabel={t("privacy.deleteConfirm")} onCancel={() => setConfirm(false)} onConfirm={() => void remove()} />}
    </>
  );
}
