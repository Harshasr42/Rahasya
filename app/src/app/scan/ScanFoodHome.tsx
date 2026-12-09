"use client";
// Scan Food (Stitch scan_food/code.html): checking-for member, label viewfinder, scanning modes, inline manual search
// (owner decision G3) and the scan-vs-intake note. The capture itself is the device camera / gallery picker that
// ScanScreen owns; barcode scanning is the existing live-camera flow (/barcode, useBarcodeCamera + BarcodeScanSheet).
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { IconButton, Sym } from "@/components/ui";
import { InfoNote, MemberPicker, SK } from "@/components/stitchKit";
import { SearchPanel } from "../search/SearchScreen";
import { useApp } from "@/components/AppState";
import { liveMembers, useFamily } from "@/family/store";
import { t } from "@/lib/i18n";

const s = (k: string, v?: Record<string, string | number>) => t(`stitch.scanFood.${k}`, v);

export type ViewState = "ready" | "capturing" | "unavailable";

export function ScanFoodHome({
  view,
  notice,
  onCapture,
  onGallery,
  onManual,
  help,
  onCloseHelp,
}: {
  view: ViewState;
  /** Feedback under the capture button (a refused photo, a retake request). */
  notice: ReactNode;
  onCapture: () => void;
  onGallery: () => void;
  onManual: () => void;
  help: boolean;
  onCloseHelp: () => void;
}) {
  const router = useRouter();
  const { data, update } = useApp();
  const fam = useFamily();
  const members = liveMembers(fam);
  const [mode, setMode] = useState<"label" | "barcode">("label");
  const chosen = members.find((m) => m.id === data.checkingFor) ?? null;
  const unavailable = view === "unavailable" && mode === "label";
  const badge = unavailable ? s("stUnavail") : mode === "barcode" ? s("stBarcode") : view === "capturing" ? s("stCapturing") : s("stateReadyBadge");

  return (
    <>
      {help && (
        <section className="bg-primary-container border border-sage-green rounded-xl p-gutter-lg flex flex-col gap-gutter-sm" aria-label={s("helpTitle")}>
          <div className="flex items-start justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <Sym name="tips_and_updates" className="text-on-primary-container text-[20px]" />
              <h2 className="font-headline text-title-md text-on-primary-container">{s("helpTitle")}</h2>
            </div>
            <button type="button" aria-label={t("stitchx.closeHelp")} onClick={onCloseHelp} className="text-on-primary-container hover:opacity-75">
              <Sym name="close" className="text-[20px]" />
            </button>
          </div>
          <ul className="font-body text-body-sm text-on-primary-container flex flex-col gap-gutter-xs list-disc pl-gutter-lg">
            <li>{s("helpPoint1")}</li>
            <li>{s("helpPoint2")}</li>
            <li>{s("helpPoint3")}</li>
          </ul>
        </section>
      )}

      {members.length > 0 && (
        <section aria-labelledby="checking-for-label" className={SK.section}>
          <div className={SK.head}>
            <span id="checking-for-label" className="font-label text-label-md text-on-surface">
              {s("checkingForLabel")}
            </span>
            <span className="font-body text-body-sm text-on-surface-variant">{chosen ? chosen.name : s("checkingNone")}</span>
          </div>
          <MemberPicker members={members} value={chosen?.id ?? null} onChange={(id) => update({ checkingFor: id })} label={s("checkingForLabel")} />
        </section>
      )}

      <section aria-labelledby="scanner-heading" className={SK.section}>
        <div className={SK.head}>
          <h2 id="scanner-heading" className={SK.h2}>
            {s("scannerTitle")}
          </h2>
          <span className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${unavailable ? "bg-surface-container-low text-on-surface-variant" : "bg-primary-container text-on-primary-container"}`}>
            <span className={`w-2 h-2 rounded-full ${unavailable ? "bg-outline" : "bg-primary"}`} aria-hidden="true" />
            <span>{badge}</span>
          </span>
        </div>

        <article className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex flex-col gap-gutter-md">
          <div className="relative rounded-lg bg-surface-container border border-outline-variant p-gutter-lg min-h-[280px] flex flex-col items-center justify-center overflow-hidden">
            {!unavailable && (
              <>
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[calc(100%-3rem)] px-gutter-sm py-gutter-xs rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface-variant font-label text-label-sm flex items-center justify-center gap-gutter-xs shadow-sm text-center">
                  <Sym name="center_focus_strong" className="text-primary text-[14px]" />
                  <span>{s("guideBadge")}</span>
                </div>
                <span aria-hidden="true" className="absolute top-3 left-3 w-6 h-6 border-t-2 border-l-2 border-primary rounded-tl-sm" />
                <span aria-hidden="true" className="absolute top-3 right-3 w-6 h-6 border-t-2 border-r-2 border-primary rounded-tr-sm" />
                <span aria-hidden="true" className="absolute bottom-3 left-3 w-6 h-6 border-b-2 border-l-2 border-primary rounded-bl-sm" />
                <span aria-hidden="true" className="absolute bottom-3 right-3 w-6 h-6 border-b-2 border-r-2 border-primary rounded-br-sm" />
              </>
            )}
            {unavailable ? (
              <div className="w-full flex flex-col items-center gap-gutter-md py-gutter-md text-center">
                <div className="w-14 h-14 rounded-full bg-surface-container-low text-on-surface-variant flex items-center justify-center">
                  <Sym name="videocam_off" className="text-[26px]" />
                </div>
                <div className="flex flex-col gap-gutter-xs max-w-[270px]">
                  <h3 className="font-headline text-title-md text-on-surface">{t("scan.photoUnavailable")}</h3>
                  <p className="font-body text-body-sm text-on-surface-variant text-pretty">{t("scan.photoUnavailableNote")}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-gutter-xs">
                  <button type="button" onClick={onManual} className={SK.pillPrimary}>
                    {t("scan.enterManually")}
                  </button>
                  <a href="#search-heading" className={SK.pillOutline}>
                    {s("searchBtn")}
                  </a>
                </div>
              </div>
            ) : mode === "barcode" ? (
              <div className="w-full max-w-[260px] flex flex-col items-center gap-gutter-md py-gutter-md">
                <div className="w-full bg-surface-container-lowest border border-outline rounded-md p-gutter-lg flex flex-col items-center gap-gutter-sm shadow-sm">
                  <div className="flex items-end justify-center gap-1 h-14 w-full" aria-hidden="true">
                    {["w-1 h-14", "w-0.5 h-12", "w-1.5 h-14", "w-0.5 h-14", "w-1 h-12", "w-2 h-14", "w-0.5 h-12", "w-1 h-14", "w-1.5 h-12", "w-0.5 h-14", "w-1 h-14", "w-1.5 h-12", "w-0.5 h-14"].map((c, i) => (
                      <span key={i} className={`${c} bg-on-surface`} />
                    ))}
                  </div>
                </div>
                <p className="font-body text-body-sm text-on-surface-variant text-center text-pretty">{s("barcodeFrameNote")}</p>
              </div>
            ) : (
              // Illustrative guide only (Stitch "Sample label guide"): these numbers are not any product's values.
              <div className="w-full max-w-[268px] relative flex flex-col items-center mt-6" aria-hidden="true">
                <div className="w-full bg-surface-container-lowest border border-outline rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
                  <div className="flex items-baseline justify-between border-b border-outline pb-gutter-xs">
                    <span className="font-headline text-label-lg text-on-surface">{s("sampleLabelTitle")}</span>
                    <span className="font-body text-label-sm text-on-surface-variant tabular-nums">{s("sampleServing")}</span>
                  </div>
                  {(
                    [
                      ["sampleEnergy", "386 kcal", ""],
                      ["sampleProtein", "11.4 g", ""],
                      ["sampleSugar", "14.2 g", ""],
                      ["sampleAddedSugar", "9.0 g", "sub"],
                      ["sampleSodium", "210 mg", "last"],
                    ] as const
                  ).map(([k, v, kind]) => (
                    <div
                      key={k}
                      className={`flex justify-between font-body text-body-sm ${kind === "sub" ? "text-on-surface-variant pl-gutter-sm" : "text-on-surface"} ${kind === "last" ? "" : "border-b border-outline-variant"} py-gutter-xs`}
                    >
                      <span>{s(k)}</span>
                      <span className={`tabular-nums ${kind === "sub" ? "" : "font-label"}`}>{v}</span>
                    </div>
                  ))}
                </div>
                <div className="w-full h-0.5 bg-primary mt-gutter-xs opacity-75" />
              </div>
            )}
          </div>

          {!unavailable && (
            <>
              <div className="flex flex-col items-center text-center gap-gutter-xs">
                <p className="font-headline text-title-md text-on-surface">{mode === "barcode" ? s("modeBarcodeTitle") : s("instrPrimary")}</p>
                <p className="font-body text-body-sm text-on-surface-variant">{mode === "barcode" ? s("modeBarcodeDesc") : s("instrSecondary")}</p>
              </div>
              <button
                type="button"
                disabled={view === "capturing"}
                onClick={mode === "barcode" ? () => router.push("/barcode") : onCapture}
                className={SK.primary}
              >
                <Sym name={mode === "barcode" ? "barcode_scanner" : "photo_camera"} className="text-[20px]" />
                <span>{mode === "barcode" ? s("modeBarcodeTitle") : s("captureLabelBtn")}</span>
              </button>
            </>
          )}
          {notice}
        </article>
      </section>

      <section aria-labelledby="modes-heading" className={SK.section}>
        <h2 id="modes-heading" className={SK.h2}>
          {s("modesTitle")}
        </h2>
        <div className="flex flex-col gap-gutter-sm">
          <ModeCard on={mode === "label"} icon="document_scanner" iconClass={mode === "label" ? "bg-primary text-on-primary" : "bg-primary-container text-on-primary-container"} title={s("modeLabelTitle")} tag={s("primaryTag")} desc={s("modeLabelDesc")} onClick={() => setMode("label")} />
          <ModeCard on={mode === "barcode"} icon="barcode_scanner" iconClass="bg-butter-yellow text-on-butter-yellow" title={s("modeBarcodeTitle")} desc={s("modeBarcodeDesc")} onClick={() => setMode("barcode")} />
          <button
            type="button"
            onClick={onGallery}
            disabled={unavailable}
            className="text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex items-center gap-gutter-md hover:border-sage-green active:scale-[0.99] transition-colors duration-state-change disabled:opacity-60"
          >
            <span className="w-10 h-10 rounded-full bg-soft-mint text-on-soft-mint flex items-center justify-center shrink-0">
              <Sym name="photo_library" className="text-[20px]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-headline text-title-md text-on-surface">{s("modeGalleryTitle")}</span>
              <span className="block font-body text-body-sm text-on-surface-variant">{s("modeGalleryDesc")}</span>
            </span>
            <Sym name="upload" className="text-on-surface-variant text-[20px] shrink-0" />
          </button>
        </div>
      </section>

      <SearchPanel heading={s("searchHeading")} />

      <InfoNote label={s("scanNoteText")}>
        <p>{s("scanNoteText")}</p>
      </InfoNote>
    </>
  );
}

/** Help toggle for the Scan Food header (Stitch help_outline button). */
export function ScanHelpButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return <IconButton icon="help_outline" label={s("helpTitle")} aria-expanded={open} onClick={onToggle} />;
}

function ModeCard({ on, icon, iconClass, title, tag, desc, onClick }: { on: boolean; icon: string; iconClass: string; title: string; tag?: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`text-left bg-surface-container-lowest border ${on ? "border-primary" : "border-outline-variant hover:border-sage-green"} rounded-xl p-gutter-md shadow-sm flex items-start gap-gutter-md active:scale-[0.99] transition-colors duration-state-change`}
    >
      <span className={`w-10 h-10 rounded-full ${iconClass} flex items-center justify-center shrink-0`}>
        <Sym name={icon} className="text-[20px]" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center justify-between gap-gutter-xs">
          <span className="font-headline text-title-md text-on-surface">{title}</span>
          {tag && <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm shrink-0">{tag}</span>}
        </span>
        <span className="block font-body text-body-sm text-on-surface-variant text-pretty">{desc}</span>
      </span>
    </button>
  );
}
