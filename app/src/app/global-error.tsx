"use client";

import { useEffect } from "react";
import { t } from "@/lib/i18n";
import "./globals.css";

// Replaces the root layout, so it brings its own <html>/<body>; fonts fall back to system faces here.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="bg-surface text-on-surface antialiased">
        <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="text-2xl font-bold">{t("sys.title")}</h1>
          <p className="max-w-sm text-base text-on-surface-variant">{t("sys.body")}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => retry()} className="min-h-12 rounded-xl bg-primary px-4 py-2 text-base font-bold text-on-primary">
              {t("sys.retry")}
            </button>
            {/* A hard navigation is intended: the router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-flex min-h-12 items-center rounded-xl border border-outline px-4 py-2 text-base font-bold text-on-surface">
              {t("sys.home")}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
