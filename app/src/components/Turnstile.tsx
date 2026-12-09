"use client";
// Cloudflare Turnstile widget. Tokens are single-use: call reset() after each use.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { turnstileSiteKey } from "@/lib/browser";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

export interface TurnstileHandle {
  reset: () => void;
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
  return new Promise((resolve, reject) => {
    const s = existing ?? document.createElement("script");
    s.addEventListener("load", () => resolve());
    s.addEventListener("error", () => reject(new Error("turnstile_blocked")));
    if (!existing) {
      s.src = SRC;
      s.async = true;
      document.head.appendChild(s);
    }
  });
}

/** `quiet`: the widget shows only if the visitor has to interact, and reserves no space until then. */
export const Turnstile = forwardRef<TurnstileHandle, { onToken: (t: string | null) => void; onError?: () => void; quiet?: boolean }>(function Turnstile(
  { onToken, onError, quiet },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const cb = useRef({ onToken, onError, quiet });
  cb.current = { onToken, onError, quiet };

  useImperativeHandle(ref, () => ({
    reset: () => {
      cb.current.onToken(null);
      if (id.current && window.turnstile) window.turnstile.reset(id.current);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !el.current || !window.turnstile) return;
        id.current = window.turnstile.render(el.current, {
          sitekey: turnstileSiteKey(),
          theme: "light",
          ...(cb.current.quiet ? { appearance: "interaction-only" } : {}),
          callback: (t: string) => cb.current.onToken(t),
          "expired-callback": () => cb.current.onToken(null),
          "error-callback": () => cb.current.onError?.(),
        });
      })
      .catch(() => cb.current.onError?.());
    return () => {
      cancelled = true;
      if (id.current && window.turnstile) window.turnstile.remove(id.current);
    };
  }, []);

  return <div ref={el} className={quiet ? "" : "min-h-[65px]"} />;
});
