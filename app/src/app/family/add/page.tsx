import { Suspense } from "react";
import { AddMember } from "./AddMember";

export default function AddMemberPage() {
  return (
    <Suspense fallback={null}>
      <AddMember />
    </Suspense>
  );
}
