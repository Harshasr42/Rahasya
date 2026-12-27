"use client";
// RAHASYA primitives — light, calm, legible. 44-px targets, words + icon for every status, aria-expanded, role=alert,
// focus trapped in dialogs, reduced motion honoured (CSS + matchMedia). Every string comes from messages/en.json.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "@/lib/i18n";
import { setLanguage, useLanguage } from "./LanguageRoot";
import type { EvidenceStatus, ExtractionState } from "@/types/nutrition";
import {
  IconAlert,
  IconCheck,
  IconChevron,
  IconClose,
  IconInfo,
  IconPencil,
  IconQuestion,
  IconRefresh,
} from "./icons";

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------- brand + header (Stitch)

export function SampleBadge() {
  return (
    <span role="status" className="inline-flex shrink-0 items-center gap-gutter-xs whitespace-nowrap rounded-full bg-butter-yellow px-gutter-sm py-gutter-xs font-label text-label-sm text-on-butter-yellow">
      {t("app.sampleBadge")}
    </span>
  );
}

/** Brand mark from the Stitch Home header (eco on a primary circle) with the app name; used by deferred screens. */
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-gutter-md">
      <span className="w-10 h-10 rounded-full bg-primary flex items-center justify-center shrink-0">
        <Sym name="eco" className="text-on-primary text-[20px]" />
      </span>
      <span className="font-headline text-title-lg text-on-surface">{t("app.name")}</span>
    </span>
  );
}

/** A Material Symbols Outlined glyph, exactly as Stitch writes it. */
export function Sym({ name, className = "", fill = false }: { name: string; className?: string; fill?: boolean }) {
  return (
    <span className={`material-symbols-outlined ${className}`} style={fill ? { fontVariationSettings: "'FILL' 1" } : undefined} aria-hidden="true">
      {name}
    </span>
  );
}

/** Stitch "EN / ಕನ್ನಡ" chip; switches the app language (kept on this device). */
export function LangChip({ className = "" }: { className?: string }) {
  const lang = useLanguage();
  return (
    <button
      type="button"
      onClick={() => setLanguage(lang === "kn" ? "en" : "kn")}
      className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md hover:bg-sage-green transition-colors duration-state-change ${className}`}
      aria-label={t("shell.langAria")}
    >
      <Sym name="translate" className="text-[16px]" />
      <span>{lang === "kn" ? "ಕನ್ನಡ / EN" : "EN / ಕನ್ನಡ"}</span>
    </button>
  );
}

const ICON_BTN =
  "inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors duration-state-change";

/** Stitch round icon button (40 px, outlined). */
export function IconButton({ icon, label, className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) {
  return (
    <button type="button" aria-label={label} {...rest} className={`${ICON_BTN} ${className}`}>
      <Sym name={icon} className="text-[20px]" />
    </button>
  );
}

/**
 * Stitch sticky header for a sub-screen: back button, title + one line, then the language chip (and any extra actions).
 * Older call sites that pass only `back` get the same header with the back label as the title.
 */
export function Header({
  title,
  sub,
  back,
  actions,
  note,
}: {
  sample?: boolean;
  step?: 1 | 2 | 3;
  title?: string;
  sub?: string;
  back?: { href: string; label: string; onClick?: () => void };
  actions?: ReactNode;
  note?: string;
}) {
  return (
    <>
      <header className="sticky top-inset z-30 backdrop-blur-xl bg-surface/80 border-b border-black/[0.05] px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          {back && (
            <Link href={back.href} onClick={back.onClick} aria-label={back.label} className={`${ICON_BTN} shrink-0`}>
              <Sym name="arrow_back" className="text-[20px]" />
            </Link>
          )}
          <div className="min-w-0">
            {title ? (
              <h1 className="scroll-mt-24 font-headline text-title-lg text-on-surface">{title}</h1>
            ) : (
              <p className="font-headline text-title-lg text-on-surface">{back?.label ?? t("app.name")}</p>
            )}
            {sub && <p className="font-body text-body-sm text-on-surface-variant">{sub}</p>}
          </div>
        </div>
        {actions ? (
          <div className="flex items-center gap-gutter-xs shrink-0">
            <LangChip />
            {actions}
          </div>
        ) : (
          <LangChip className="shrink-0" />
        )}
      </header>
      {note && (
        <p role="note" className="border-b border-outline-variant bg-surface-container-low px-page-margin py-gutter-sm text-center font-body text-body-sm text-on-surface-variant">
          {note}
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- bottom navigation (Stitch: exactly 5 tabs)

type Tab = { href: string; key: string; icon: string; match: readonly string[] };
const TABS: readonly Tab[] = [
  { href: "/", key: "tabs.home", icon: "home", match: ["/"] },
  { href: "/family", key: "tabs.family", icon: "group", match: ["/family"] },
  { href: "/scan", key: "tabs.scan", icon: "qr_code_scanner", match: ["/scan", "/barcode", "/search", "/product", "/choose", "/compare"] },
  { href: "/tracking", key: "tabs.tracking", icon: "monitoring", match: ["/tracking"] },
  { href: "/saved", key: "tabs.saved", icon: "favorite", match: ["/saved"] },
];

export function activeTab(pathname: string): string | null {
  return TABS.find((tab) => tab.match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(`${m}/`))))?.href ?? null;
}

/** Content column: 448 px everywhere (Stitch max-w-md); Comparison alone widens to 672 px (sm:max-w-2xl). */
export const columnClass = (pathname: string) => (pathname.startsWith("/compare") ? "max-w-md sm:max-w-2xl" : "max-w-md");

/** The Stitch app column: <div class="min-h-screen w-full max-w-md mx-auto bg-surface flex flex-col relative">. */
export function AppColumn({ children }: { children: ReactNode }) {
  // No usePathname() here: a route with unknown params (/share/[token]) would then need a boundary around the content.
  // The compare page marks itself instead (data-wide-column), which keeps the width in the first paint.
  return <div className="min-h-screen w-full max-w-md has-[[data-wide-column]]:sm:max-w-2xl mx-auto bg-surface flex flex-col relative">{children}</div>;
}

export function BottomNav() {
  const pathname = usePathname() ?? "/";
  const active = activeTab(pathname);
  // The export draws the Scan circle two ways: with a ring when Scan, Tracking or Saved is the current tab, and plain
  // on Home and Family. Its label is primary on Scan screens, on-surface on Home/Family and inherited elsewhere.
  const ring = active === "/scan" || active === "/tracking" || active === "/saved";
  const scanLabel = active === "/scan" ? "text-primary" : active === "/tracking" || active === "/saved" ? "" : "text-on-surface";
  // The Add Food export draws no tab bar; the shop counter needs the whole height (its logo leads Home).
  if (/^\/(log|retail)\/?$/.test(pathname)) return null;
  return (
    <nav
      aria-label={t("tabs.label")}
      className={`pointer-events-none fixed bottom-0 left-1/2 -translate-x-1/2 w-full ${columnClass(pathname)} z-40 px-gutter-md pt-gutter-sm`}
      style={{ paddingBottom: "calc(12px + var(--inset-b))" }}
    >
      <div className="pointer-events-auto mx-auto grid max-w-[400px] grid-cols-5 items-center rounded-full border border-black/[0.07] bg-white/85 px-gutter-sm py-gutter-xs shadow-[0_8px_30px_rgba(0,0,0,0.08)] backdrop-blur-xl">
        {TABS.map(({ href, key, icon }) => {
          const on = active === href;
          if (href === "/scan")
            return (
              <Link
                key={href}
                href={href}
                data-scan-tab
                aria-current={on ? "page" : undefined}
                className={`flex flex-col items-center justify-center -mt-4 gap-gutter-xs ${on || !ring ? "text-primary" : "text-on-surface-variant hover:text-on-surface"}`}
              >
                <span className={`w-12 h-12 rounded-full bg-primary text-on-primary shadow-md ${ring ? "ring-4 ring-primary-container " : ""}flex items-center justify-center`}>
                  <Sym name={icon} className="text-[24px]" />
                </span>
                <span className={`font-label text-label-sm ${scanLabel}`.trim()}>{t(key)}</span>
              </Link>
            );
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-gutter-xs rounded-full py-gutter-xs ${on ? "bg-primary/10 text-primary" : "text-on-surface-variant hover:text-on-surface"}`}
            >
              <Sym name={icon} className="text-[22px]" fill={on} />
              <span className={`font-label text-label-sm${on && (href === "/tracking" || href === "/saved") ? " text-primary" : ""}`}>{t(key)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------- page layout helpers

/** Standard screen body: 16-px gutter, room for the bottom navigation, a calm entrance. */
/** Stitch <main>: page margin, 16-px top, 24-px section gap, room for the fixed bottom navigation. */
export function Page({ children, className = "", pad = 144 }: { children: ReactNode; className?: string; wide?: boolean; pad?: 144 | 184 }) {
  return (
    <main
      className={`flex-1 px-page-margin pt-gutter-lg ${pad === 184 ? "pb-44" : "pb-36"} flex flex-col gap-section ${className}`}
      style={{ paddingBottom: `calc(${pad}px + var(--inset-b))` }}
    >
      {children}
    </main>
  );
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
  awaiting_confirmation: { cls: "bg-accent-wash text-on-warning-container", icon: <IconQuestion size={14} /> },
  needs_review: { cls: "bg-danger-wash text-danger", icon: <IconAlert size={14} /> },
  corrected_by_user: { cls: "bg-muted text-ink", icon: <IconPencil size={14} /> },
  user_confirmed: { cls: "bg-primary-wash text-on-success-container", icon: <IconCheck size={14} /> },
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
  primary: "bg-primary-wash text-on-success-container",
  accent: "bg-accent-wash text-on-warning-container",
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
  primary: "bg-primary text-on-primary shadow-[var(--shadow-soft)] hover:bg-primary-ink disabled:bg-muted disabled:text-ink-3 disabled:shadow-none",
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

/** The first control gets the focus, or the one marked data-autofocus. A new `onClose` never moves the focus again. */
function useFocusTrap(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const el = ref.current;
    const before = document.activeElement as HTMLElement | null;
    const focusables = () =>
      [...(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((x) => !x.hasAttribute("disabled"));
    (el?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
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
  }, [ref]);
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
        className={`max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white px-4 pb-[calc(1.5rem+var(--inset-b))] pt-2 shadow-[var(--shadow-lift)] transition-transform duration-500 ease-[var(--ease-drawer)] [@starting-style]:translate-y-full ${closing ? "translate-y-full" : ""}`}
      >
        <div className="cursor-grab touch-none pb-1 pt-1 active:cursor-grabbing" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-black/15" aria-hidden="true" />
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
  cancelLabel,
  onConfirm,
  onCancel,
  destructive = false,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  /** When "Cancel" itself would be unclear. */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(box, onCancel);
  // Portalled like Sheet: an animated parent would otherwise shrink the backdrop to its own box.
  return createPortal(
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
            {cancelLabel ?? t("app.cancel")}
          </Button>
          <Button variant={destructive ? "danger" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- loading

/** Shown while a screen or a step is getting ready: a leaf with a scan line passing over it, and one short line. */
export function Loader({ label, className = "" }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-gutter-md py-16 ${className}`}>
      <span className="rahasya-loader" aria-hidden="true">
        <Sym name="eco" className="text-[32px]" />
      </span>
      <span className="font-body text-body-sm text-on-surface-variant">{label ?? t("app.loading")}</span>
    </div>
  );
}

/** A whole screen still loading its saved data: header space kept, loader centred. */
export function ScreenLoader({ label }: { label?: string }) {
  return (
    <main className="flex-1 flex items-center justify-center px-page-margin">
      <Loader label={label} />
    </main>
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
  useEffect(() => {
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
    const from = prev.current;
    const target = Number(m[1]);
    const decimals = m[2]?.length ?? 0;
    prev.current = target;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 600);
      const eased = 1 - (1 - k) ** 3; // ease-out
      el.textContent = k < 1 ? `${(from + (target - from) * eased).toFixed(decimals)}${m[3]}` : value;
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = value;
    };
  }, [value, fromZero]);
  return (
    <span ref={ref} className={`num ${className}`}>
      {value}
    </span>
  );
}
