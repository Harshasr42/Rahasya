"use client";
// Looks up a basket's barcodes on OUR server and keeps asking for the ones that were busy: about three minutes, with
// growing gaps, then it stops and says so. The request holds barcodes only. An answer, once known, is never asked again,
// also when Next hides the page and shows it later (effects run again; the answers here stay).
import { useCallback, useEffect, useRef, useState } from "react";
import { asProduct, barcodeView, catalogueToCurrent, entryToCurrent, type Current } from "./productView";
import { apiUrl } from "./apiUrl";
import type { Answer, Answers } from "@/retail/basketItems";

const MAX = 80;
const GAPS_S = [3, 6, 12, 20, 30, 45, 60];
const settled = (a: Answer | undefined) => !!a && a.k !== "busy" && a.k !== "looking";

/** Everything a doubtful match lists, as one record: it is only ever read for warnings. */
function merged(all: Current[]): Current | null {
  if (!all.length) return null;
  const tags = (k: "allergenTags" | "tracesTags") => [...new Set(all.flatMap((c) => c[k] ?? []))];
  return { ...all[0], ingredients: all.map((c) => c.ingredients).filter(Boolean).join(". ") || null, allergenTags: tags("allergenTags"), tracesTags: tags("tracesTags") };
}
export function answerOf(r: { k?: unknown; body?: unknown }): Answer {
  if (r.k === "none" || r.k === "bad") return { k: "none" };
  if (r.k !== "found") return { k: "busy" };
  const v = barcodeView(200, r.body);
  const p = asProduct(v);
  if (p) return { k: "found", current: p.current };
  if (v.k === "identified") return { k: "unsure", current: merged(v.entries.flatMap((e) => entryToCurrent(e)?.current ?? [])) };
  return { k: "unsure", current: v.k === "variants" ? merged(v.products.map(catalogueToCurrent)) : null };
}

async function ask(codes: string[], signal: AbortSignal): Promise<Answers> {
  const out: Answers = Object.fromEntries(codes.map((c) => [c, { k: "busy" }]));
  try {
    const res = await fetch(apiUrl("/api/products/batch"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes }), cache: "no-store", signal });
    const body = (await res.json().catch(() => null)) as { results?: { code?: unknown; k?: unknown; body?: unknown }[] } | null;
    if (res.ok && Array.isArray(body?.results)) for (const r of body.results) if (typeof r?.code === "string" && r.code in out) out[r.code] = answerOf(r);
  } catch {
    // Offline or cut off: still "busy", which the page shows and asks again.
  }
  return out;
}

export function useBasketLookup(codes: string[]): { answers: Answers; retry: (() => void) | null } {
  const [answers, setAnswers] = useState<Answers>({});
  const known = useRef<Answers>({});
  const [round, setRound] = useState(0);
  const [stopped, setStopped] = useState(false);
  const key = [...new Set(codes)].join(",");
  useEffect(() => {
    const all = key ? key.split(",") : [];
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async (n: number) => {
      const todo = all.filter((c) => !settled(known.current[c]));
      for (let i = 0; i < todo.length; i += MAX) {
        const got = await ask(todo.slice(i, i + MAX), ac.signal);
        if (ac.signal.aborted) return;
        // Still being asked again: "looking". Only the last try leaves it "busy".
        const more = n < GAPS_S.length;
        for (const [c, a] of Object.entries(got)) known.current = { ...known.current, [c]: a?.k === "busy" && more ? { k: "looking" } : a };
        setAnswers(known.current);
      }
      if (all.every((c) => settled(known.current[c]))) return;
      if (n < GAPS_S.length) timer = setTimeout(() => void run(n + 1), GAPS_S[n] * 1000);
      else setStopped(true);
    };
    void run(0);
    return () => {
      ac.abort();
      clearTimeout(timer);
    };
  }, [key, round]);
  const retry = useCallback(() => {
    setStopped(false);
    known.current = Object.fromEntries(Object.entries(known.current).map(([c, a]) => [c, a?.k === "busy" ? { k: "looking" } : a]));
    setAnswers(known.current);
    setRound((r) => r + 1);
  }, []);
  return { answers, retry: stopped && codes.some((c) => answers[c]?.k === "busy") ? retry : null };
}
