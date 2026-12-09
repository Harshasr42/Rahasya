// The Android app (Capacitor, androidScheme https) calls the hosted API from this origin. Auth is a bearer token,
// never a cookie, so allowing it gives a web page nothing it could not do with its own requests.
export const APP_ORIGIN = "https://localhost";

export function corsHeaders(origin: string | null): Record<string, string> | null {
  if (origin !== APP_ORIGIN) return null;
  return {
    "Access-Control-Allow-Origin": APP_ORIGIN,
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}
