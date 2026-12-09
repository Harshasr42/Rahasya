import { ScreenLoader } from "@/components/ui";

// Shown while the next screen's code is still arriving, instead of the old screen appearing frozen.
export default function Loading() {
  return <ScreenLoader />;
}
