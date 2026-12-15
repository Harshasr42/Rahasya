import Link from "next/link";
import { t } from "@/lib/i18n";

export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-2xl font-bold text-on-surface">{t("sys.nfTitle")}</h1>
      <p className="max-w-sm text-base text-on-surface-variant">{t("sys.nfBody")}</p>
      <Link href="/" className="pressable inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-4 py-2 text-base font-bold text-on-primary">
        {t("sys.home")}
      </Link>
    </main>
  );
}
