import { Suspense } from "react";
import { MemberScreen } from "./MemberScreen";

export default function MemberPage() {
  return (
    <Suspense>
      <MemberScreen />
    </Suspense>
  );
}
