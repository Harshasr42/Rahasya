"use client";
// RAHASYA primitives — "the label, decoded". 44-px targets, text chips, aria-expanded, role=alert, reduced motion.
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { t } from "@/lib/i18n";
import type { EvidenceStatus, ExtractionState } from "@/types/nutrition";
import { IconAlert, IconCheck, IconChevron, IconClose, IconPencil, IconQuestion } from "./icons";

gsap.registerPlugin(useGSAP);

export function SampleBadge() {
  return (
    <span role="status" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-ink bg-turmeric px-3 py-1 text-sm font-bold text-ink">
      <span className="size-2 rounded-full bg-ink" aria-hidden="true" />
      {t("app.sampleBadge")}
    </span>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span aria-hidden="true" className="grid size-10 place-items-center rounded-[12px] bg-turmeric font-[family-name:var(--font-display)] text-xl font-extrabold leading-none shadow-[0_0_24px_-4px_rgb(245_165_36/0.7)]">
        R
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-[family-name:var(--font-display)] text-lg font-extrabold tracking-[0.08em]">{t("app.name")}</span>
        <span className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-3">{t("app.nameSub")}</span>
      </span>
    </span>
  );
}

const STEPS = ["nav.find", "nav.understand", "nav.compare"] as const;

export function Header({ sample, step, note }: { sample: boolean; step?: 1 | 2 | 3; note?: string }) {
  return (
    <header className="sticky top-0 z-30 border-b-2 border-ink bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-2.5">
        <Link href="/" className="pressable -m-1 rounded-xl p-1" aria-label={t("app.name")}>
          <Wordmark />
        </Link>
        {sample && <SampleBadge />}
      </div>
      {step && (
        <nav aria-label="Steps" className="mx-auto max-w-xl px-4 pb-2.5">
          <ol className="flex gap-1.5">
            {STEPS.map((k, i) => {
              const n = i + 1;
              const state = n < step ? "done" : n === step ? "now" : "todo";
              return (
                <li key={k} aria-current={state === "now" ? "step" : undefined} className={`min-w-0 ${state === "now" ? "flex-[2.4] sm:flex-1" : "flex-1"}`}>
                  <span
                    className={`block h-1.5 rounded-full transition-colors duration-300 ${state === "done" ? "bg-ink" : state === "now" ? "bg-turmeric" : "bg-hair"}`}
                  />
                  <span className={`mt-1 block truncate text-[13px] ${state === "now" ? "font-bold text-ink" : "text-ink-3"}`}>
                    {n}.<span className={state === "now" ? "" : "hidden sm:inline"}> {t(k)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
      {note && (
        <p role="note" className="border-t-2 border-ink bg-turmeric px-4 py-2 text-center text-[14px] font-bold leading-snug text-ink">
          {note}
        </p>
      )}
    </header>
  );
}

const CHIP: Record<ExtractionState, { cls: string; icon: ReactNode }> = {
  awaiting_confirmation: { cls: "border-ink bg-turmeric-wash text-ink", icon: <IconQuestion size={14} /> },
  needs_review: { cls: "border-chilli bg-chilli-wash text-chilli", icon: <IconAlert size={14} /> },
  corrected_by_user: { cls: "border-ink bg-card text-ink", icon: <IconPencil size={14} /> },
  user_confirmed: { cls: "border-leaf bg-leaf-wash text-leaf", icon: <IconCheck size={14} /> },
  not_readable: { cls: "border-ink-3 bg-paper-2 text-ink-2", icon: <IconClose size={14} /> },
  not_declared: { cls: "border-ink-3 bg-paper-2 text-ink-2", icon: <IconMinusDash /> },
  external_record: { cls: "border-slate bg-card text-slate", icon: <IconQuestion size={14} /> },
};
function IconMinusDash() {
  return <span aria-hidden="true" className="inline-block h-0.5 w-3 rounded bg-current" />;
}

/** Extraction-state chip: icon + words, never colour alone. */
export function StateChip({ state }: { state: ExtractionState }) {
  const c = CHIP[state];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border-[1.5px] px-2 py-0.5 text-xs font-bold ${c.cls}`}>
      {c.icon}
      {t(`state.${state}`)}
    </span>
  );
}

/** "printed" vs "calculated" — declared and derived values look different. */
export function Tag({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return (
    <span
      className={`inline-block rounded-[4px] border-[1.5px] border-ink px-1.5 py-px text-[11px] font-bold uppercase tracking-[0.08em] ${filled ? "bg-ink text-paper" : "text-ink"}`}
    >
      {children}
    </span>
  );
}

/** Evidence status as a rubber stamp. Exact doc 03 §2 wording. */
export function EvidenceStamp({ status, label }: { status?: EvidenceStatus; label?: string }) {
  const text = label ?? t(`evidence.${status}`);
  return (
    <span className="inline-block -rotate-1 rounded-[6px] border-2 border-double border-ink-2 px-2 py-0.5 text-[12px] font-bold uppercase leading-snug tracking-[0.04em] text-ink-2">
      {text}
    </span>
  );
}

export function Expander({ label, children, className = "", tone = "link" }: { label: string; children: ReactNode; className?: string; tone?: "link" | "panel" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`pressable flex min-h-11 w-full items-center gap-2 text-left ${tone === "panel" ? "rounded-xl border-2 border-ink bg-card px-3 py-2 font-bold" : "py-2 text-[15px] font-bold text-ink underline decoration-turmeric decoration-2 underline-offset-4"}`}
      >
        <IconChevron size={18} className={`shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
        {label}
      </button>
      <div id={id} className={`grid transition-[grid-template-rows] duration-300 ease-[var(--ease-out)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} inert={!open}>
        <div className="overflow-hidden">
          {open && <div className="mt-1 rounded-xl border-2 border-ink bg-card p-3 text-[15px]">{children}</div>}
        </div>
      </div>
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "ink" }) {
  const v =
    variant === "primary"
      ? "border-2 border-ink bg-turmeric text-ink shadow-[0_8px_18px_-10px_rgb(20_18_15/0.55)] active:shadow-[0_3px_8px_-6px_rgb(20_18_15/0.5)] disabled:border-hair disabled:bg-paper-2 disabled:text-ink-3 disabled:shadow-none"
      : variant === "ink"
        ? "border-2 border-ink bg-ink text-paper disabled:bg-hair disabled:border-hair"
        : variant === "secondary"
          ? "border-2 border-ink bg-card text-ink disabled:border-hair disabled:text-ink-3"
          : "text-ink underline decoration-turmeric decoration-2 underline-offset-4";
  return (
    <button
      type="button"
      {...rest}
      className={`pressable inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 text-base font-bold disabled:cursor-not-allowed ${v} ${className}`}
    >
      {children}
    </button>
  );
}

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(onDone, 2600);
    return () => clearTimeout(id);
  }, [message, onDone]);
  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-6 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border-2 border-ink bg-ink px-4 py-3 text-paper shadow-[0_12px_30px_-10px_rgb(20_18_15/0.6)] transition-[opacity,transform] duration-400 [@starting-style]:translate-y-6 [@starting-style]:opacity-0"
    >
      <span className="grid size-7 place-items-center rounded-full bg-turmeric text-ink">
        <IconCheck size={16} />
      </span>
      <span className="font-bold">{message}</span>
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-ink/45 transition-opacity duration-300 [@starting-style]:opacity-0"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-[28px] border-x-2 border-t-2 border-ink bg-paper px-4 pb-6 pt-2 shadow-[0_-20px_40px_-20px_rgb(20_18_15/0.5)] transition-transform duration-500 ease-[var(--ease-drawer)] [@starting-style]:translate-y-full">
        <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-hair" aria-hidden="true" />
        <div className="label-rule mb-3 flex items-center justify-between pt-2">
          <h2 className="text-xl font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} className="pressable grid size-11 place-items-center rounded-full border-2 border-ink bg-card" aria-label={t("profiles.close")}>
            <IconClose size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex gap-3 rounded-2xl border-2 border-chilli bg-chilli-wash p-3 text-base text-ink">
      <IconAlert size={22} className="mt-0.5 shrink-0 text-chilli" />
      <div>{children}</div>
    </div>
  );
}

/**
 * Animates the number inside a formatted display string ("7.4 g", "147 mg") from its previous value.
 * The final text is always exactly `value` (formatNutrient's output); reduced motion sets it instantly.
 */
export function AnimatedNumber({ value, className = "", fromZero = false }: { value: string; className?: string; fromZero?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const m = /^(\d+(?:\.(\d+))?)(\s.*)$/.exec(value);
      const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (fromZero && prev.current === null && m && !reduce) prev.current = 0; // count up on first render
      if (!m || prev.current === null || reduce) {
        el.textContent = value;
        prev.current = m ? Number(m[1]) : null;
        return;
      }
      const target = Number(m[1]);
      const decimals = m[2]?.length ?? 0;
      const state = { v: prev.current };
      prev.current = target;
      gsap.to(state, {
        v: target,
        duration: 0.6,
        ease: "power3.out",
        onUpdate: () => {
          el.textContent = `${state.v.toFixed(decimals)}${m[3]}`;
        },
        onComplete: () => {
          el.textContent = value;
        },
      });
    },
    { dependencies: [value] },
  );
  return (
    <span ref={ref} className={`num ${className}`}>
      {value}
    </span>
  );
}
