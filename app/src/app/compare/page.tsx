import { CompareHub } from "./CompareHub";

export default function Page() {
  // The marker widens the app column (AppColumn: has-[[data-wide-column]]) without AppColumn reading the URL.
  return (
    <>
      <span data-wide-column hidden />
      <CompareHub />
    </>
  );
}
