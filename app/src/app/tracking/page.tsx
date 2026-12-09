import { redirect } from "next/navigation";

// The Stitch "Daily Nutrition Tracking" screen is built in Phase 4. Until then the Tracking tab opens the Family
// screen, where each member's day is shown, rather than inventing a screen.
export default function TrackingPage() {
  redirect("/family");
}
