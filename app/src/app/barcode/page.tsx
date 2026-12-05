import { Suspense } from "react";
import { BarcodeScreen } from "./BarcodeScreen";

export default function Page() {
  return (
    <Suspense>
      <BarcodeScreen />
    </Suspense>
  );
}
