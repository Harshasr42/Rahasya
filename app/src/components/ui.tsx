"use client";
// RAHASYA primitives — light, calm, legible. 44-px targets, words + icon for every status, aria-expanded, role=alert,
// focus trapped in dialogs, reduced motion honoured (CSS + gsap.matchMedia). Every string comes from messages/en.json.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { t } from "@/lib/i18n";
import type { EvidenceStatus, ExtractionState } from "@/types/nutrition";
import {
  IconAlert,
  IconBarcode,
  IconBookmark,
  IconCheck,
  IconChevron,
  IconClose,
  IconCompare,
  IconInfo,
  IconMore,
  IconPencil,
  IconQuestion,
  IconRefresh,
  IconUsers,
} from "./icons";

gsap.registerPlugin(useGSAP);

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------- brand + header

export function SampleBadge() {
  return (
    <span role="status" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent-wash px-3 py-1 text-[13px] font-bold text-accent-ink">
      <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
      {t("app.sampleBadge")}
    </span>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-[10px] bg-primary font-[family-name:var(--font-display)] text-lg font-extrabold leading-none">
        R
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-[family-name:var(--font-display)] text-[17px] font-extrabold tracking-[0.06em]">{t("app.name")}</span>
        <span className="mt-0.5 text-[12px] font-bold text-ink-3">{t("app.nameSub")}</span>
      </span>
    </span>
  );
}

/**
 * Sticky top bar: wordmark, an optional back link and the sample badge. `step` is accepted for older call sites and
 * ignored: the bottom navigation now says where you are.
 */
export function Header({ note, back }: { sample: boolean; step?: 1 | 2 | 3; note?: string; back?: { href: string; label: string } }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/75 backdrop-blur-md">
      <div className="mx-auto flex min-h-[3.75rem] max-w-xl items-center justify-between gap-3 px-4 py-2.5 lg:max-w-6xl lg:px-8 lg:pr-[34rem]">
        {back ? (
          <Link href={back.href} className="pressable -ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 font-bold text-ink-2">
            <IconChevron size={18} className="rotate-180" />
            {back.label}
          </Link>
        ) : (
          <Link href="/" className="pressable -m-1 rounded-xl p-1" aria-label={t("app.name")}>
            <Wordmark />
          </Link>
        )}
      </div>
      {note && (
        <p role="note" className="border-t border-line bg-info-wash px-4 py-2 text-center text-[14px] font-bold leading-snug text-info">
          {note}
        </p>
      )}
    </header>
  );
}

// ---------------------------------------------------------------- bottom navigation (5 core features)

const TABS = [
  { href: "/", key: "tabs.scan", icon: IconBarcode, match: ["/", "/barcode", "/scan", "/search", "/product"] },
  { href: "/compare", key: "tabs.compare", icon: IconCompare, match: ["/compare", "/choose"] },
  { href: "/family", key: "tabs.family", icon: IconUsers, match: ["/family"] },
  { href: "/saved", key: "tabs.saved", icon: IconBookmark, match: ["/saved"] },
  { href: "/more", key: "tabs.more", icon: IconMore, match: ["/more", "/retail", "/journey", "/about"] },
] as const;

export function activeTab(pathname: string): string | null {
  return TABS.find((tab) => tab.match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(`${m}/`))))?.href ?? null;
}

export function BottomNav() {
  const pathname = usePathname() ?? "/";
  const active = activeTab(pathname);
  return (
    <nav aria-label={t("tabs.label")} className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(var(--inset-b)+0.625rem)] lg:bottom-auto lg:left-auto lg:right-[max(1rem,calc((100vw-72rem)/2+2rem))] lg:top-1.5 lg:px-0 lg:pb-0">
      <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 gap-1 rounded-full border border-line-strong/70 bg-surface/85 p-1.5 shadow-[var(--shadow-lift)] backdrop-blur-xl lg:flex lg:max-w-none lg:p-1 lg:shadow-[var(--shadow-soft)]">
        {TABS.map(({ href, key, icon: Icon }) => {
          const on = active === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={`pressable flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-full text-[12px] font-bold lg:min-h-10 lg:flex-row lg:gap-1.5 lg:px-4 lg:text-[14px] transition-colors duration-200 ${on ? "bg-primary text-on-primary" : "text-ink-3 hover:text-ink"}`}
              >
                <span className="grid h-6 place-items-center lg:h-5">
                  <Icon size={21} />
                </span>
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// ---------------------------------------------------------------- page layout helpers

/** Standard screen body: 16-px gutter, room for the bottom navigation, a calm entrance. */
export function Page({ children, className = "", wide = false }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <main className={`page-in mx-auto w-full ${wide ? "max-w-xl lg:max-w-6xl lg:px-8" : "max-w-xl lg:max-w-3xl"} px-4 pb-[calc(var(--nav-h)+2rem)] pt-5 ${className}`}>{children}</main>;
}

export function Card({ children, className = "", as: As = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <As className={`rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)] ${className}`}>{children}</As>;
}

/** A row that leads somewhere: icon, title, one line of help, chevron. */
export function NavRow({ href, icon, title, note, onClick }: { href?: string; icon?: ReactNode; title: string; note?: string; onClick?: () => void }) {
  const inner = (
    <>
      {icon && <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-wash text-primary">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        {note && <span className="block text-[14px] text-ink-3">{note}</span>}
      </span>
      <IconChevron size={18} className="shrink-0 text-ink-3" />
    </>
  );
  const cls = "pressable flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/60";
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

// ---------------------------------------------------------------- status

const CHIP: Record<ExtractionState, { cls: string; icon: ReactNode }> = {
  awaiting_confirmation: { cls: "bg-accent-wash text-accent-ink", icon: <IconQuestion size={14} /> },
  needs_review: { cls: "bg-danger-wash text-danger", icon: <IconAlert size={14} /> },
  corrected_by_user: { cls: "bg-muted text-ink", icon: <IconPencil size={14} /> },
  user_confirmed: { cls: "bg-primary-wash text-primary-ink", icon: <IconCheck size={14} /> },
  not_readable: { cls: "bg-muted text-ink-2", icon: <IconClose size={14} /> },
  not_declared: { cls: "bg-muted text-ink-2", icon: <IconMinusDash /> },
  external_record: { cls: "bg-info-wash text-info", icon: <IconInfo size={14} /> },
};
function IconMinusDash() {
  return <span aria-hidden="true" className="inline-block h-0.5 w-3 rounded bg-current" />;
}

/** Extraction-state chip: icon + words, never colour alone. */
export function StateChip({ state }: { state: ExtractionState }) {
  const c = CHIP[state];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${c.cls}`}>
      {c.icon}
      {t(`state.${state}`)}
    </span>
  );
}

export type PillTone = "neutral" | "info" | "primary" | "accent" | "danger";
const PILL: Record<PillTone, string> = {
  neutral: "bg-muted text-ink-2",
  info: "bg-info-wash text-info",
  primary: "bg-primary-wash text-primary-ink",
  accent: "bg-accent-wash text-accent-ink",
  danger: "bg-danger-wash text-danger",
};
/** A small status label. Always words (and usually an icon), never colour alone. */
export function StatusPill({ tone = "neutral", icon, children, wrap = false }: { tone?: PillTone; icon?: ReactNode; children: ReactNode; wrap?: boolean }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1 px-2.5 py-0.5 text-[13px] font-bold ${wrap ? "rounded-lg text-left leading-snug" : "whitespace-nowrap rounded-full"} ${PILL[tone]}`}>
      {icon}
      {children}
    </span>
  );
}

/** "printed" vs "calculated" — declared and derived values look different. */
export function Tag({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return <span className={`inline-block rounded-md px-1.5 py-px text-[12px] font-bold ${filled ? "bg-ink text-bg" : "bg-muted text-ink-2"}`}>{children}</span>;
}

/** Evidence status, in its exact doc 03 §2 wording. */
export function EvidenceStamp({ status, label }: { status?: EvidenceStatus; label?: string }) {
  return (
    <StatusPill tone="neutral" wrap>
      {label ?? t(`evidence.${status}`)}
    </StatusPill>
  );
}

// ---------------------------------------------------------------- disclosure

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
        className={`pressable flex min-h-11 w-full items-center gap-2 text-left ${tone === "panel" ? "rounded-xl border border-line bg-surface px-3 py-2 font-bold" : "py-2 text-[15px] font-bold text-primary"}`}
      >
        <IconChevron size={18} className={`shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
        {label}
      </button>
      <div id={id} className={`grid transition-[grid-template-rows] duration-300 ease-[var(--ease-out)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} inert={!open}>
        <div className="overflow-hidden">{open && <div className="mt-1 rounded-xl border border-line bg-surface p-3 text-[15px]">{children}</div>}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- actions + inputs

export type ButtonVariant = "primary" | "secondary" | "ghost" | "ink" | "danger";
const BTN: Record<ButtonVariant, string> = {
  primary: "bg-primary shadow-[var(--shadow-soft)] hover:bg-primary-ink disabled:bg-muted disabled:text-ink-3 disabled:shadow-none",
  ink: "bg-ink text-bg hover:bg-ink-2 disabled:bg-line disabled:text-ink-3",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-muted disabled:text-ink-3",
  ghost: "text-primary hover:bg-primary-wash",
  danger: "border border-danger/30 bg-danger-wash text-danger hover:bg-danger hover:text-bg",
};
export function Button({ children, variant = "primary", className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button type="button" {...rest} className={`pressable inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 text-base font-bold disabled:cursor-not-allowed ${BTN[variant]} ${className}`}>
      {children}
    </button>
  );
}

export function TextField({
  label,
  error,
  hint,
  id: idProp,
  className = "",
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: string }) {
  const auto = useId();
  const id = idProp ?? auto;
  const describe = [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="text-[14px] font-bold text-ink-2">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={describe}
        {...rest}
        className={`mt-1 min-h-12 w-full rounded-xl border bg-surface px-3 text-lg ${error ? "border-danger" : "border-line-strong"} focus:border-primary`}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-[14px] text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-1 text-[15px] font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- feedback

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
      className="fixed inset-x-4 bottom-[calc(var(--nav-h)+0.75rem)] z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-bg shadow-[var(--shadow-lift)] transition-[opacity,transform] duration-300 [@starting-style]:translate-y-4 [@starting-style]:opacity-0"
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary">
        <IconCheck size={16} />
      </span>
      <span className="font-bold">{message}</span>
    </div>
  );
}

export function Alert({ children, tone = "danger" }: { children: ReactNode; tone?: "danger" | "info" }) {
  const info = tone === "info";
  return (
    <div role={info ? "note" : "alert"} className={`flex gap-3 rounded-2xl p-3 text-base text-ink ${info ? "bg-info-wash" : "bg-danger-wash"}`}>
      {info ? <IconInfo size={22} className="mt-0.5 shrink-0 text-info" /> : <IconAlert size={22} className="mt-0.5 shrink-0 text-danger" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A failure explained in plain words with one next step (never a raw error). */
export function ErrorState({ title, body, onRetry, children }: { title: string; body?: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <div role="alert" className="rounded-2xl border border-danger/20 bg-danger-wash p-4">
      <p className="flex items-start gap-2 font-bold text-ink">
        <IconAlert size={20} className="mt-0.5 shrink-0 text-danger" />
        {title}
      </p>
      {body && <p className="mt-1 pl-7 text-[15px] text-ink-2">{body}</p>}
      {(onRetry || children) && (
        <div className="mt-3 flex flex-wrap gap-2 pl-7">
          {onRetry && (
            <Button variant="secondary" onClick={onRetry}>
              <IconRefresh size={18} /> {t("app.retry")}
            </Button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong px-5 py-8 text-center">
      {icon && <span className="grid size-14 place-items-center rounded-2xl bg-primary-wash text-primary">{icon}</span>}
      <p className="mt-3 text-lg font-extrabold">{title}</p>
      {body && <p className="mt-1 max-w-[40ch] text-[15px] text-ink-3">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A placeholder sized to the content it stands for. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />;
}

// ---------------------------------------------------------------- overlays

function useFocusTrap(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const el = ref.current;
    const before = document.activeElement as HTMLElement | null;
    const focusables = () =>
      [...(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((x) => !x.hasAttribute("disabled"));
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab") return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [ref, onClose]);
}

/** Bottom sheet with a spring and drag-to-dismiss (pull the handle or header down past ~1/4, or flick). */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y0: number; t0: number; dy: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => {
    if (reduceMotion()) return onClose();
    setClosing(true);
    window.setTimeout(onClose, 260);
  }, [onClose]);
  useFocusTrap(panel, close);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { y0: e.clientY, t0: performance.now(), dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (panel.current) panel.current.style.transition = "none";
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    panel.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    const el = panel.current;
    if (!d || !el) return;
    el.style.transition = "";
    const velocity = d.dy / Math.max(1, performance.now() - d.t0);
    if (d.dy > el.offsetHeight / 4 || velocity > 0.6) close();
    else el.style.transform = "";
  };

  // Portalled to <body>: inside the page's stacking context the bottom navigation would cover the sheet's buttons.
  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-ink/45 backdrop-blur-[2px] transition-opacity duration-300 [@starting-style]:opacity-0 ${closing ? "opacity-0" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div
        ref={panel}
        className={`max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-bg px-4 pb-[calc(1.5rem+var(--inset-b))] pt-2 shadow-[var(--shadow-lift)] transition-transform duration-500 ease-[var(--ease-drawer)] [@starting-style]:translate-y-full ${closing ? "translate-y-full" : ""}`}
      >
        <div className="cursor-grab touch-none pb-1 pt-1 active:cursor-grabbing" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="mx-auto mb-2 h-1.5 w-11 rounded-full bg-line-strong" aria-hidden="true" />
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{title}</h2>
            <button type="button" onClick={close} className="pressable grid size-11 place-items-center rounded-full bg-muted" aria-label={t("profiles.close")}>
              <IconClose size={18} />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Accessible confirmation (used before anything is deleted). Focus is trapped; Escape cancels. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  destructive = false,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(box, onCancel);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 transition-opacity duration-200 [@starting-style]:opacity-0" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        ref={box}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-[var(--shadow-lift)] transition-transform duration-200 [@starting-style]:scale-95"
      >
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        {body && <p className="mt-2 text-ink-2">{body}</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel}>
            {t("app.cancel")}
          </Button>
          <Button variant={destructive ? "danger" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- numbers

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
      const reduce = reduceMotion();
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
