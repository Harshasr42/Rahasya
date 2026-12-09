import { Suspense } from "react";
import { AddFood } from "./AddFood";

export default function LogPage() {
  return (
    <Suspense fallback={null}>
      <AddFood />
    </Suspense>
  );
}
