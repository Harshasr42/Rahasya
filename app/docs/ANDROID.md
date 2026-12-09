# RAHASYA for Android

The Android app is a Capacitor 8 shell around a **static export of this Next.js app**. The screens are inside the APK;
the API routes, AI keys and service key stay on a **hosted backend** that you deploy. App id `app.rahasya.nutrition`
(permanent once published on Play), minSdk 24, targetSdk 36.

## 1. Deploy the backend (you)

1. Import the repository into Vercel (or any Node host) with `app/` as the root directory. It is an ordinary
   `next build` / `next start`; `src/proxy.ts` answers CORS for the app's origin `https://localhost`.
2. Server environment variables (values from your own accounts, never committed):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`
   (or `ANTHROPIC_API_KEY`, `EXTRACT_MODEL`), `OFF_CONTACT_EMAIL`,
   `OFF_BASE_URL=https://world.openfoodfacts.org` (the default is the staging server).
   Do **not** set `NEXT_PUBLIC_ALLOW_FIXTURES`.
3. Cloudflare Turnstile: add `localhost` (for the Android app) and your domain to the widget's hostnames.
4. Apply migration `0006_households_quota_protect.sql` before opening the backend to others (needs your approval).
   Run `supabase/checks/P0006_check.sql` (read-only) in the SQL editor before and after: rows 1-5 must read false
   afterwards, rows 6-8 true.
5. Check your environment first, without printing values: `npm run check:deploy -- path/to/env-file`
   (it also flags sample mode being on and the staging Open Food Facts address).
6. Host on Vercel, which overwrites `x-forwarded-for` with the real client address. The per-IP limits trust that
   header, so on any other host put a proxy in front that does the same.
7. Supabase: Authentication → Anonymous sign-ins on, and the Turnstile captcha on.

Paid AI routes: label reading (`/api/extract`) and bill reading (`/api/ai/bill-extract`) need a signed-in caller, a
per-user limit and the daily household quota. Bill summary and complaint draft use the AI only for a signed-in caller
with quota left; everyone else gets the standard template. All AI calls share the one daily quota (30 by default).

### Vercel setup checklist

1. New Project → import the repo → **Root Directory: `app`** → framework Next.js. Do not deploy before the cap below is set.
2. Settings → Environment Variables (Production), names only: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` (mark Sensitive), `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`,
   `GEMINI_API_KEY`, `GEMINI_MODEL`, `OFF_CONTACT_EMAIL`, `OFF_BASE_URL=https://world.openfoodfacts.org`.
   Leave `NEXT_PUBLIC_ALLOW_FIXTURES` unset. `.env.local` has no `OFF_BASE_URL`, so the staging default would apply: set it.
3. Before deploying, run `npm run check:deploy -- <env file>` on a file holding the same names; every row must read ok.

### AI spending cap (required before the backend is public)

Anyone can create many anonymous accounts, and each gets its own daily quota (30). The quota and rate limits slow abuse
but are **not a cost ceiling**. The ceiling must come from the provider account:

- Google AI Studio / Google Cloud (Gemini): set a billing **budget with alerts**, and a **per-day request quota cap** on
  the Generative Language API for this key's project. Use a project used only for RAHASYA, with a hard billing cap or
  prepaid credit if available. Restrict the key to that API.
- If `ANTHROPIC_API_KEY` is used instead: set a monthly spend limit in the Anthropic Console (Settings → Limits).
- Rotate the key if a cost spike appears; Supabase captcha (Turnstile) on anonymous sign-in limits account creation.

## 2. Point the app at it

Create `app/.env.mobile` (gitignored):

```
NEXT_PUBLIC_API_BASE=https://your-backend.example
```

The Supabase URL, anon key and Turnstile site key are read from `.env.local`. **Only `NEXT_PUBLIC_*` values reach the
bundle**; the build copies the app without API routes, Proxy or env files, then scans the output for server secrets and
deletes it if one is found.

## 3. Build

Needs Node 22+, the Android SDK (platform 36) and JDK 21 (Android Studio's bundled one is used). Create
`android/local.properties` once: `sdk.dir=C:/Users/<you>/AppData/Local/Android/Sdk`.

| Command (in `app/`) | Result |
|---|---|
| `npm run android:apk` | `android/app/build/outputs/apk/debug/app-debug.apk` (testing) |
| `npm run android:release` | release APK and AAB; refuses to run without an https `NEXT_PUBLIC_API_BASE` |

Without `NEXT_PUBLIC_API_BASE` the debug APK still builds; only on-device features work in it.
Icons and splash: `node scripts/android-icons.mjs`.

## 4. Sign a release (when you have a key)

Create your own upload key once and keep it and its passwords safe (losing it blocks updates):

```
keytool -genkeypair -v -keystore rahasya-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Put it in `android/` and create `android/keystore.properties` (both gitignored):

```
storeFile=rahasya-upload.jks
storePassword=…
keyAlias=upload
keyPassword=…
```

Then `npm run android:release`. Without this file the release outputs are unsigned and cannot be installed.
Raise `versionCode` in `android/app/build.gradle` for every upload.

## 5. Install on a phone

Phone: Settings → About phone → tap Build number seven times → Developer options → USB debugging. Connect, accept the
prompt, then:

```
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

(`adb` is in `<sdk>/platform-tools`.) Or copy the APK to the phone and open it, allowing installs from that source.

## 6. Phone checklist

1. Installs and opens on its own (no browser bar). 2. Camera permission: deny, then allow; photograph a label.
3. Barcode scan; camera released on leaving. 4. Gallery upload. 5. AI extraction (paid call, with a backend).
6. Review and correct values. 7. Portion. 8. Add and choose a family member. 9. Log food; Tracking totals.
10. Compare, Save, open Saved, like, remove. 11. English ↔ Kannada. 12. WhatsApp share opens with the text; export
opens the share sheet. 13. Sign-in survives a restart. 14. Airplane mode, then recovery. 15. Back button; close and
reopen.

## Notes

- `android:allowBackup` is off: family and food-log data stays on the phone and is not copied to cloud backup.
- Clearing the app's storage or uninstalling deletes the family data and the anonymous sign-in. Export first.
- The service worker is not used inside the app; the screens are already on the device.
