"use client";
// The existing anonymous sign-in (Turnstile), shown only when something is about to be kept on the server.
import { useRef, useState } from "react";
import { Turnstile, type TurnstileHandle } from "./Turnstile";
import { SK } from "./stitchKit";
import { signInAnonymously } from "@/lib/browser";
import { t } from "@/lib/i18n";

export function SignInGate({ onSignedIn }: { onSignedIn: () => void }) {
  const [failed, setFailed] = useState(false);
  const widget = useRef<TurnstileHandle>(null);
  const busy = useRef(false);
  async function token(tk: string | null) {
    if (!tk || busy.current) return;
    busy.current = true;
    const r = await signInAnonymously(tk).catch(() => ({ ok: false as const }));
    busy.current = false;
    if (r.ok) onSignedIn();
    else {
      setFailed(true);
      widget.current?.reset();
    }
  }
  return (
    <div className={`${SK.card} flex flex-col gap-gutter-sm`} role="group" aria-label={t("savedAlt.signInTitle")}>
      <p className="font-headline text-title-md text-on-surface">{t("savedAlt.signInTitle")}</p>
      <p className="font-body text-body-sm text-on-surface-variant">{t("savedAlt.signInBody")}</p>
      <Turnstile ref={widget} onToken={(tk) => void token(tk)} onError={() => setFailed(true)} />
      {failed && (
        <p role="alert" className="font-body text-body-sm text-error">
          {t("savedAlt.signInFailed")}
        </p>
      )}
    </div>
  );
}
