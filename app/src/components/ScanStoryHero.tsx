"use client";
// The wow moment, told in 6 seconds: SCAN → ANSWER → BETTER CHOICE → HOW IT WAS CALCULATED.
// Every number is computed from the REAL recorded Open Food Facts record for Boost (8909106018327) by the same engine
// the app uses, and the alternative comes from the recorded real comparison — nothing is typed in. Badged as recorded.
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import boost from "@/lib/__fixtures__/off-v3.6-product-boost.json";
import { mapProductV36 } from "@/lib/off/mapper";
import { calculate } from "@/nutrition/engine";
import { formatNutrient } from "@/nutrition/format";
import { IconCheck } from "./icons";

gsap.registerPlugin(useGSAP);

const mapped = mapProductV36(boost.body, boost.capturedAt);
const nutrients = mapped.kind === "unrecognised_schema" || !mapped.data ? [] : mapped.data.nutrients;
const sugar = nutrients.find((n) => n.nutrientId === "total_sugars" && n.declaredValue !== null);
const PACK = mapped.kind !== "unrecognised_schema" && mapped.data?.product.netQty ? mapped.data.product.netQty : null;
const calc = sugar && PACK ? calculate(sugar, { kind: "quantity", value: PACK, unit: "g" }) : null;
const ANSWER = calc && !calc.blocked ? formatNutrient(calc.value, "g") : null;
const EXPR = calc && !calc.blocked ? `${calc.expression} = ${calc.value.toString()}` : null;

type Alt = { name: string; alt: string; orig: string } | null;

export function ScanStoryHero() {
  const root = useRef<HTMLDivElement>(null);
  const [alt, setAlt] = useState<Alt>(null);

  // The better choice: replay the recorded real comparison (lazy; works offline).
  useEffect(() => {
    let live = true;
    if (mapped.kind === "unrecognised_schema" || !mapped.data) return;
    const { product } = mapped.data;
    import("@/fixtures/sampleCompare")
      .then(({ sampleCompare }) => sampleCompare(product, nutrients, "protein"))
      .then((r) => {
        const c = r.candidates?.[0];
        if (live && c) setAlt({ name: [c.product.brand, c.product.name].filter(Boolean).join(" ").replace(/^(\w+) \1/i, "$1"), alt: c.goal.alternative.display, orig: c.goal.original.display });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.2, defaults: { ease: "power3.out" } });
        tl.set(".s-answer, .s-chip-alt, .s-chip-how, .s-done", { autoAlpha: 0 })
          .set(".s-scan", { autoAlpha: 1 })
          .set(".s-pack", { y: 30, rotate: -8, autoAlpha: 0 })
          .to(".s-pack", { y: 0, rotate: -4, autoAlpha: 1, duration: 0.7 })
          .fromTo(".s-laser", { top: "18%" }, { top: "78%", duration: 0.55, repeat: 3, yoyo: true, ease: "sine.inOut" }, "-=0.1")
          .to(".s-done", { autoAlpha: 1, scale: 1, duration: 0.25 }, "-=0.1")
          .to(".s-scan", { autoAlpha: 0, y: -16, duration: 0.35 }, "+=0.2")
          .fromTo(".s-answer", { autoAlpha: 0, y: 24, scale: 0.92 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: "back.out(1.7)" }, "<0.1")
          .fromTo(".s-num", { textContent: 0 }, { textContent: Number(ANSWER?.split(" ")[0] ?? 0), duration: 0.9, snap: { textContent: 0.1 }, ease: "power2.out" }, "<")
          .fromTo(".s-chip-alt", { autoAlpha: 0, x: 40, y: 10 }, { autoAlpha: 1, x: 0, y: 0, duration: 0.6, ease: "back.out(1.5)" }, "+=0.5")
          .fromTo(".s-chip-how", { autoAlpha: 0, x: -40, y: -10 }, { autoAlpha: 1, x: 0, y: 0, duration: 0.6, ease: "back.out(1.5)" }, "+=0.35")
          .to({}, { duration: 3.2 })
          .to(".s-answer, .s-chip-alt, .s-chip-how, .s-pack, .s-done", { autoAlpha: 0, duration: 0.4 });
        gsap.to(".s-float", { y: -8, duration: 2.4, ease: "sine.inOut", repeat: -1, yoyo: true });
        return () => tl.kill();
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [alt !== null] },
  );

  if (!ANSWER) return null;
  return (
    <div ref={root} className="relative mx-auto mt-6 h-[400px] w-full max-w-[420px] select-none sm:h-[440px]" aria-label="Recorded example: scan Boost, see the answer, see a better choice">
      {/* ember glow */}
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 size-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(245_165_36/0.45),rgb(214_90_30/0.18)_45%,transparent_70%)] blur-2xl" />

      {/* glass phone */}
      <div className="s-float glass absolute left-1/2 top-2 h-[380px] w-[210px] -translate-x-1/2 rounded-[38px] p-2.5 sm:h-[420px] sm:w-[230px]">
        <div className="relative h-full overflow-hidden rounded-[30px] bg-[#0d0906]">
          <div className="absolute left-1/2 top-2 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />
          {/* 1 · scan */}
          <div className="s-scan absolute inset-0 grid place-items-center">
            <div className="s-pack relative grid h-40 w-32 place-items-center rounded-2xl border border-[#ffcf73]/40 bg-gradient-to-br from-[#5b2e12] via-[#3a1a0b] to-[#1a0c05] shadow-[0_20px_40px_-12px_rgb(0_0_0/0.8)]">
              <span className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight text-[#ffcf73]">Boost</span>
              <div className="absolute bottom-3 left-1/2 flex h-10 w-24 -translate-x-1/2 items-end gap-[2px] rounded bg-white px-1.5 py-1">
                {[3, 1, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1].map((w, i) => (
                  <span key={i} className="h-full bg-black" style={{ width: w }} />
                ))}
              </div>
              <span className="s-laser absolute inset-x-1 h-0.5 rounded bg-[#ff4d4d] shadow-[0_0_12px_3px_rgb(255_77_77/0.7)]" style={{ top: "70%" }} />
            </div>
            <span className="s-done absolute bottom-10 inline-flex items-center gap-1.5 rounded-full bg-[#74d394] px-3 py-1 text-[12px] font-bold text-[#0d1a10]">
              <IconCheck size={13} /> 8909106018327
            </span>
          </div>
          {/* 2 · answer */}
          <div className="s-answer absolute inset-x-3 top-14 rounded-3xl border border-[#ffcf73]/30 bg-[#211812] p-4 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#ad977f]">Total sugars · calculated</p>
            <p className="mt-1 font-[family-name:var(--font-display)] text-[3.1rem] font-extrabold leading-none text-[#ffcf73] [text-shadow:0_0_28px_rgb(245_165_36/0.6)]">
              <span className="s-num">{ANSWER.split(" ")[0]}</span>
              <span className="text-2xl"> g</span>
            </p>
            <p className="mt-1.5 text-[12px] text-[#dccab5]">in this {PACK} g sachet</p>
            <div className="mt-3 space-y-1.5 text-left">
              {["Energy", "Protein", "Sodium"].map((n) => (
                <div key={n} className="flex items-center justify-between rounded-lg bg-[#1a120c] px-2.5 py-1.5 text-[11px]">
                  <span className="font-bold text-[#f6eadb]">{n}</span>
                  <span className="rounded border border-[#f6eadb]/30 px-1 text-[9px] font-bold uppercase text-[#ad977f]">calculated</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3 · better choice */}
      {alt && (
        <div className="s-chip-alt glass absolute right-0 top-[44%] w-[175px] rounded-2xl p-3 sm:-right-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#74d394]">Better choice · more protein</p>
          <p className="mt-0.5 font-[family-name:var(--font-display)] text-2xl font-extrabold leading-none text-[#f6eadb]">
            {alt.alt} <span className="text-[12px] font-bold text-[#ad977f]">vs {alt.orig}</span>
          </p>
          <p className="mt-1 truncate text-[11px] text-[#dccab5]">{alt.name} · per 100 g</p>
        </div>
      )}
      {/* 4 · trust */}
      {EXPR && (
        <div className="s-chip-how glass absolute bottom-4 left-0 w-[190px] rounded-2xl p-3 sm:-left-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#ffcf73]">How was this calculated?</p>
          <p className="num mt-1 text-[13px] font-bold text-[#f6eadb]">{EXPR}</p>
          <p className="mt-0.5 text-[10px] text-[#ad977f]">Printed per 100 g × portion ÷ 100</p>
        </div>
      )}
      <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-3 rounded-full border border-[#ffcf73]/40 bg-[#120d09]/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#ffcf73] backdrop-blur">
        Recorded example · real Boost record
      </span>
    </div>
  );
}
