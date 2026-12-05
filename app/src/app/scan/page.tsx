import { Suspense } from "react";
import { ScanScreen } from "./ScanScreen";

export default function ScanPage() {
  return (
    <Suspense>
      <ScanScreen />
    </Suspense>
  );
}
