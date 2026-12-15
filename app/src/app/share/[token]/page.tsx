import { Suspense } from "react";
import type { Metadata } from "next";
import { ShareBasket } from "./ShareBasket";

// The link is a secret: keep it out of search results and out of Referer headers.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense>
      <ShareBasket params={params} />
    </Suspense>
  );
}
