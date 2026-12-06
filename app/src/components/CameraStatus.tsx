"use client";
// What a camera session says when it is not simply "on": one message per known state (src/lib/useBarcodeCamera.ts),
// plus the recovery buttons. Shared by the Barcode screen and the Retail scan sheet.
import { Button } from "./ui";
import { t } from "@/lib/i18n";
import { camMessageKey, canRetry, isProblem, offersAvailableCamera, type CamState } from "@/lib/useBarcodeCamera";

export function CameraStatus({ state, onRetry, onUseAvailable }: { state: CamState; onRetry: () => void; onUseAvailable: () => void }) {
  if (!isProblem(state)) return null;
  return (
    <div className="flex max-w-[40ch] flex-col items-center gap-2 text-center">
      <p role="alert" className="text-[15px] font-bold">
        {t(camMessageKey(state))}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {canRetry(state) && (
          <Button variant="secondary" onClick={onRetry}>
            {t("barcode.tryAgain")}
          </Button>
        )}
        {offersAvailableCamera(state) && (
          <Button variant="secondary" onClick={onUseAvailable}>
            {t("barcode.useAvailable")}
          </Button>
        )}
      </div>
    </div>
  );
}
