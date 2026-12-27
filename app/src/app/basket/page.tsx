import type { Metadata } from "next";
import { BasketScreen } from "./BasketScreen";

// Someone's shopping: keep it out of search results and Referer headers.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return <BasketScreen />;
}
