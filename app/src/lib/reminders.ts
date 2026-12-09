"use client";
// The bell's list: unfinished things worked out from what is already on this phone. Nothing is sent or scheduled;
// a reminder disappears by itself once the thing is done.
import { useApp } from "@/components/AppState";
import { liveMembers, useFamily } from "@/family/store";
import { localDay } from "@/family/model";
import { labelOf } from "@/lib/productName";
import { pendingRows } from "@/lib/productView";

export type Reminder = { id: string; icon: string; title: string; titleVars?: Record<string, string | number>; body: string; bodyVars?: Record<string, string | number>; href: string };

export function useReminders(): { ready: boolean; list: Reminder[] } {
  const fam = useFamily();
  const { data, ready } = useApp();
  if (!fam.ready || !ready) return { ready: false, list: [] };
  const list: Reminder[] = [];
  const members = liveMembers(fam);

  if (!members.some((m) => m.isSelf)) list.push({ id: "profile", icon: "person", title: "p5.rem.profile", body: "p5.rem.profileBody", href: "/family/add?self=1" });

  const scan = data.scan;
  if (scan && data.mode?.kind !== "fixture") {
    const p = pendingRows(scan.nutrients);
    const n = p.awaiting.length + p.needsReview.length;
    if (n > 0) list.push({ id: "confirm", icon: "fact_check", title: "p5.rem.confirm", titleVars: { name: labelOf(scan.product) }, body: "p5.rem.confirmBody", bodyVars: { n }, href: "/product" });
  }

  const today = localDay();
  if (members.length > 0 && !fam.entries.some((e) => !e.deletedAt && e.day === today)) list.push({ id: "log", icon: "restaurant", title: "p5.rem.log", body: "p5.rem.logBody", href: "/log" });

  const { a, b } = data.compare;
  if (a && b) list.push({ id: "compare", icon: "compare_arrows", title: "p5.rem.compareReady", body: "p5.rem.compareReadyBody", href: "/compare" });
  else if (a || b) list.push({ id: "compare", icon: "compare_arrows", title: "p5.rem.compareOne", body: "p5.rem.compareOneBody", href: "/compare" });

  return { ready: true, list };
}
