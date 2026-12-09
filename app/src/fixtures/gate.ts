// The one switch for sample (fixture) mode. Off in every production build, so a real user cannot turn on sample data
// with ?fixture= or with state an earlier visit left behind. On in `next dev`, and in a build made with
// `npm run build:e2e` (sets NEXT_PUBLIC_ALLOW_FIXTURES=1 for the Playwright suite).
export const FIXTURES_ENABLED = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ALLOW_FIXTURES === "1";

/** `?fixture=`, or null when sample mode is off. Screens read the parameter only through this. */
export const fixtureParam = (params: { get(name: string): string | null }): string | null => (FIXTURES_ENABLED ? params.get("fixture") : null);
