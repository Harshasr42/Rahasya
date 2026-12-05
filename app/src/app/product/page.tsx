import { Suspense } from "react";
import { ProductScreen } from "./ProductScreen";

export default function Page() {
  return (
    <Suspense>
      <ProductScreen />
    </Suspense>
  );
}
