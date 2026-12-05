import { Suspense } from "react";
import { SearchScreen } from "./SearchScreen";

export default function Page() {
  return (
    <Suspense>
      <SearchScreen />
    </Suspense>
  );
}
