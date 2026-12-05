"use client";
// Home hero: a sample label is decoded in front of the visitor and splits into three people's possible portions.
// Sample numbers (fixture "clear"): 24.5 g total sugars per 100 g, 30 g serving → 1 / 0.5 / 1.5 servings.
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { t } from "@/lib/i18n";
import { calculate } from "@/nutrition/engine";
import { formatNutrient } from "@/nutrition/format";
import { FIXTURES } from "@/fixtures";
import type { NutrientRecord } from "@/types/nutrition";
import { IconCheck, IconQuestion } from "./icons";
import { SampleBadge } from "./ui";

gsap.registerPlugin(useGSAP);

const ROW_IDS = ["energy", "total_sugars", "saturated_fat", "sodium"] as const;
const sample = FIXTURES.clear.status === "ok" ? FIXTURES.clear.nutrients : [];
const rows = ROW_IDS.map((id) => sample.find((n) => n.nutrientId === id)).filter((n): n is NutrientRecord => Boolean(n));
const sugar = rows.find((r) => r.nutrientId === "total_sugars");
// The family amounts are computed by the real engine, not typed in.
const PEOPLE = (["1", "0.5", "1.5"] as const).map((count, i) => {
  const r = sugar ? calculate({ ...sugar, extractionState: "user_confirmed" }, { kind: "servings", count }) : null;
  return { name: ["Appa", "Amma", "Ravi"][i], count, display: r && !r.blocked ? formatNutrient(r.value, "g") : "" };
});

export function LabelDecodeHero() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // Plays when the hero is actually on screen (on phones it sits below the three find options).
        const tl = gsap.timeline({ delay: 0.2, paused: true });
        const io = new IntersectionObserver(
          (es) => {
            if (es.some((e) => e.isIntersecting)) {
              tl.play();
              io.disconnect();
            }
          },
          { threshold: 0.35 },
        );
        if (root.current) io.observe(root.current);
        tl.set(".hero-done", { opacity: 0, y: 6 })
          .set(".hero-person", { opacity: 0, y: -28, scale: 0.92 })
          .fromTo(".hero-beam", { yPercent: -120 }, { yPercent: 1100, duration: 1.5, ease: "power2.inOut" })
          .to(".hero-wait", { opacity: 0, y: -6, duration: 0.2, stagger: 0.22 }, 0.55)
          .to(".hero-done", { opacity: 1, y: 0, duration: 0.3, ease: "power3.out", stagger: 0.22 }, 0.7)
          .to(".hero-sugar", { backgroundColor: "var(--color-turmeric)", duration: 0.35 }, "+=0.15")
          .to(".hero-person", { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: "back.out(1.6)", stagger: 0.12 }, "+=0.05")
          .fromTo(".hero-line", { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: "power3.out", stagger: 0.12 }, "<");
        return () => {
          io.disconnect();
          tl.kill();
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <div ref={root} className="relative">
      <div className="relative overflow-hidden rounded-xl border-2 border-ink bg-card shadow-[0_30px_60px_-34px_rgb(20_18_15/0.55)]">
        <div className="hero-beam pointer-events-none absolute inset-x-0 top-0 z-10 h-10 motion-reduce:hidden bg-gradient-to-b from-transparent via-turmeric/35 to-turmeric opacity-90" aria-hidden="true" />
        <div className="flex items-start justify-between gap-2 border-b-[6px] border-ink px-4 pb-2 pt-3">
          <div>
            <p className="font-[family-name:var(--font-display)] text-[22px] font-extrabold uppercase leading-none tracking-[0.01em] sm:text-[26px]">{t("scan.panelTitle")}</p>
            <p className="mt-1 text-[13px] text-ink-2">{t("basis.per_100g")} · {t("basis.per_serving", { qty: "30", unit: "g" })}</p>
          </div>
          <SampleBadge />
        </div>
        <ul>
          {rows.map((r) => (
            <li key={r.nutrientId} className={`flex items-center justify-between gap-3 border-b border-hair px-4 py-2.5 last:border-0 ${r.nutrientId === "total_sugars" ? "hero-sugar" : ""}`}>
              <span className="font-bold">{t(`nutrient.${r.nutrientId}`)}</span>
              <span className="flex items-center gap-3">
                <span className="num text-xl font-extrabold">
                  {r.declaredValue} {r.declaredUnit}
                </span>
                <span className="relative inline-grid w-[8.6rem] justify-items-end">
                  <span className="hero-wait col-start-1 row-start-1 inline-flex items-center gap-1 rounded-full border-[1.5px] border-ink bg-turmeric-wash px-2 py-0.5 text-xs font-bold motion-reduce:hidden">
                    <IconQuestion size={13} />
                    {t("state.awaiting_confirmation")}
                  </span>
                  <span className="hero-done col-start-1 row-start-1 opacity-0 motion-reduce:opacity-100 inline-flex items-center gap-1 rounded-full border-[1.5px] border-leaf bg-leaf-wash px-2 py-0.5 text-xs font-bold text-leaf">
                    <IconCheck size={13} />
                    {t("state.user_confirmed")}
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2" aria-label={t("home.heroPeople")}>
        {PEOPLE.map((p) => (
          <div key={p.name} className="hero-person rounded-2xl border-2 border-ink bg-card p-3">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="hidden size-7 place-items-center rounded-full bg-turmeric text-sm font-extrabold sm:grid">
                {p.name[0]}
              </span>
              <span className="truncate font-bold">{p.name}</span>
            </div>
            <div className="num mt-2 text-2xl font-extrabold leading-none sm:text-3xl">{p.display}</div>
            <div className="hero-line mt-2 h-1.5 origin-left rounded-full bg-slate" style={{ width: `${(Number(p.count) / 1.5) * 100}%` }} aria-hidden="true" />
            <div className="mt-1.5 text-[12px] leading-tight text-ink-3">
              {t("nutrient.total_sugars")} · {p.count === "1" ? `1 ${t("family.serving")}` : `${p.count} ${t("family.servings")}`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
