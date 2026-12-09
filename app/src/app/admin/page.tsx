"use client";
// /admin — shared-catalogue review (web only: left out of the Android bundle). The admin token is sent once to the
// server, which answers with an HttpOnly cookie; the page never stores the token. No contributor ids are shown.
import { useEffect, useState } from "react";
import { Button, Card, Header, Page } from "@/components/ui";
import { t } from "@/lib/i18n";

type Key = { barcode: string; packQty: string; packUnit: string; variantKey: string; market: string; preparation: string };
type Entry = { id: string; status: string; createdAt: string; nutrients: { nutrientId: string; value: string; unit: string; basis: string }[] };
type Waiting = { key: Key; name: string; states: Record<string, string>; eligible: number; entries: Entry[] };
type Reduced = { version_id: string; nutrient_id: string; field_basis: string; published_agreeing: number; remaining_evidence: number };
type Data = { reduced: Reduced[]; waiting: Waiting[] };

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin", cache: "no-store" });
  return { status: res.status, body: (await res.json().catch(() => null)) as unknown };
}

export default function AdminPage() {
  const [token, setToken] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const r = await call("GET", "/api/admin/catalogue");
    if (r.status === 200) return setData(r.body as Data);
    setData(null);
    if (r.status !== 401) setMsg(t("admin.error"));
  }
  useEffect(() => {
    void load(); // eslint-disable-line react-hooks/set-state-in-effect -- loads with an existing session cookie, if any
  }, []);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await call("POST", "/api/admin/session", { token });
    setToken(""); // sent once, then forgotten
    setBusy(false);
    if (r.status !== 200) return setMsg(t("admin.wrongToken"));
    setMsg(null);
    await load();
  }
  async function act(body: unknown) {
    setBusy(true);
    const r = await call("POST", "/api/admin/catalogue", body);
    setBusy(false);
    setMsg(r.status === 200 ? t("admin.done") : t("admin.error"));
    await load();
  }

  return (
    <>
      <Header sample={false} back={{ href: "/more", label: t("tabs.more") }} />
      <Page>
        <h1 className="text-[2rem] font-semibold leading-tight">{t("admin.title")}</h1>
        {msg && (
          <p role="status" className="mt-2 font-bold">
            {msg}
          </p>
        )}
        {!data ? (
          <form onSubmit={signIn} className="mt-4 flex flex-col gap-2">
            <label htmlFor="admin-token" className="font-bold">
              {t("admin.token")}
            </label>
            <input id="admin-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className="min-h-12 rounded-xl border border-line bg-surface px-3" />
            <Button type="submit" disabled={busy || !token}>
              {t("admin.signIn")}
            </Button>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            <section aria-labelledby="reduced-h">
              <h2 id="reduced-h" className="text-xl font-semibold">
                {t("admin.reducedTitle")}
              </h2>
              {data.reduced.length === 0 && <p className="text-ink-2">{t("admin.none")}</p>}
              {data.reduced.map((r) => (
                <Card key={`${r.version_id}-${r.nutrient_id}`} className="mt-2">
                  <p className="font-bold">{t("admin.reducedLine", { nutrient: t(`nutrient.${r.nutrient_id}`), remaining: r.remaining_evidence, published: r.published_agreeing })}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(["kept", "withdrawn", "needs_more_evidence"] as const).map((d) => (
                      <Button key={d} variant="secondary" disabled={busy} onClick={() => void act({ action: "review", versionId: r.version_id, decision: d })}>
                        {t(`admin.decision.${d}`)}
                      </Button>
                    ))}
                  </div>
                </Card>
              ))}
            </section>
            <section aria-labelledby="waiting-h">
              <h2 id="waiting-h" className="text-xl font-semibold">
                {t("admin.waitingTitle")}
              </h2>
              {data.waiting.length === 0 && <p className="text-ink-2">{t("admin.none")}</p>}
              {data.waiting.map((w) => (
                <Card key={`${w.key.barcode}-${w.key.packQty}-${w.key.variantKey}-${w.key.market}-${w.key.preparation}`} className="mt-2">
                  <p className="font-bold">
                    {w.name} · {w.key.barcode} · {w.key.packQty} {w.key.packUnit} · {w.key.market}
                  </p>
                  <p className="text-[14px] text-ink-2">{t("admin.eligible", { n: w.eligible })}</p>
                  <ul className="mt-2 space-y-1 text-[14px]">
                    {Object.entries(w.states).map(([id, state]) => (
                      <li key={id}>
                        <span className="font-bold">{t(`nutrient.${id}`)}</span>: {t(`admin.state.${state}`)}
                        {state === "close_not_identical" &&
                          [...new Set(w.entries.flatMap((e) => e.nutrients.filter((n) => n.nutrientId === id).map((n) => n.value)))].map((v) => (
                            <Button key={v} variant="secondary" className="ml-2 min-h-9" disabled={busy} onClick={() => void act({ action: "pick", key: w.key, nutrientId: id, value: v })}>
                              {t("admin.pick", { value: v })}
                            </Button>
                          ))}
                      </li>
                    ))}
                  </ul>
                  <details className="mt-2">
                    <summary className="cursor-pointer font-bold">{t("admin.entries", { n: w.entries.length })}</summary>
                    <ul className="mt-1 space-y-2 text-[14px]">
                      {w.entries.map((e) => (
                        <li key={e.id}>
                          {e.createdAt.slice(0, 10)} · {t(`admin.status.${e.status}`)} · {e.nutrients.map((n) => `${t(`nutrient.${n.nutrientId}`)} ${n.value} ${n.unit}`).join(", ")}
                          <span className="ml-2 inline-flex gap-2">
                            <Button variant="secondary" className="min-h-9" disabled={busy || e.status === "rejected"} onClick={() => void act({ action: "reject", contributionId: e.id })}>
                              {t("admin.reject")}
                            </Button>
                            <Button variant="secondary" className="min-h-9" disabled={busy} onClick={() => void act({ action: "block", contributionId: e.id })}>
                              {t("admin.block")}
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </Card>
              ))}
            </section>
            <Button variant="ghost" onClick={() => void call("DELETE", "/api/admin/session").then(() => setData(null))}>
              {t("admin.signOut")}
            </Button>
          </div>
        )}
      </Page>
    </>
  );
}
