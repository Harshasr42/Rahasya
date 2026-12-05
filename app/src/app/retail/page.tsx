import { Suspense } from "react";
import { RetailScreen } from "./RetailScreen";

export default function Page() {
  return (
    <Suspense>
      <RetailScreen />
    </Suspense>
  );
}
