"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { t } from "@/lib/i18n";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main role="alert" className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-2xl font-bold text-on-surface">{t("sys.title")}</h1>
      <p className="max-w-sm text-base text-on-surface-variant">{t("sys.body")}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => retry()}>{t("sys.retry")}</Button>
        <Link href="/" className="pressable inline-flex min-h-12 items-center justify-center rounded-xl border border-outline px-4 py-2 text-base font-bold text-on-surface">
          {t("sys.home")}
        </Link>
      </div>
    </main>
  );
}
