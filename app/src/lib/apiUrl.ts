// Where the API lives. The web app calls its own origin; the Android app is a static bundle, so its build sets
// NEXT_PUBLIC_API_BASE to the hosted backend (scripts/build-mobile.mjs refuses anything but HTTPS).
const BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/+$/, "");

export const apiUrl = (path: string) => `${BASE}${path}`;
/** The public address of the app, for links that leave this device. */
export const publicOrigin = () => BASE || window.location.origin;
