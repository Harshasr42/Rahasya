import { Suspense } from "react";
import { Tracking } from "./Tracking";

export default function TrackingPage() {
  return (
    <Suspense fallback={null}>
      <Tracking />
    </Suspense>
  );
}
