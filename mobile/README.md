# Akasavani Android app

This folder is the **phone app**. The website stays in `frontend/`. Both use the same backend in `backend/`.

The Android project is a Capacitor shell. It opens the Akasavani website, so browser users and Play Store users see the same product. Web deploys reach phones without rewriting the UI.

## Keep both

| | Folder | Who uses it |
|---|---|---|
| Website | `frontend/` | Browsers, installed PWA |
| API | `backend/` | Website and Android app |
| Android | `mobile/` | Play Store / sideloaded APK |

Do not delete `frontend/` to ship Android. The phone app needs that site on HTTPS.

## Local run

1. Start Postgres, then the API (`backend`, `npm run dev`) and the website with HTTPS (`frontend`, `npm run dev:https`). Phone cameras only open on HTTPS.
2. Point the website at an API address the phone can reach. On a real phone, `localhost` is the phone, so use this PC's LAN IP in `frontend/.env.local` and add that origin to `CORS_ORIGIN`.
3. Copy `mobile/.env.example` to `mobile/.env` and set `AKASAVANI_APP_URL`:
   - Android emulator: `https://10.0.2.2:3000`
   - Phone on Wi-Fi: `https://<pc-lan-ip>:3000`
   - If this PC's Wi-Fi IP changed, run `powershell -File mobile/scripts/set-lan-url.ps1`
4. Then:

```bash
cd mobile
npm install
npx cap add android   # first time only
npm run icons
npm run sync
npx cap open android
```

On this PC a debug APK can be built with:

```powershell
. .\scripts\use-android-env.ps1
npm run apk:debug
```

The file is `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. On this OneDrive folder the Gradle work happens in `%LOCALAPPDATA%\akasavani-android-build`, then the APK is copied back to that path.

Play Store builds must use an `https://` site. HTTP is only for local testing.

## Play Store package

Needs JDK 21 and an Android SDK with API 36. Capacitor 8 targets API 36, which Play Store requires for new apps. Release signing reads `android/keystore.properties` (see `keystore.properties.example`).

```bash
cd mobile
# set AKASAVANI_APP_URL=https://your-live-site
npm run aab:release
```

The release script refuses a local or Wi-Fi address. The upload file is `mobile/android/app/build/outputs/bundle/release/app-release.aab`.

Before the first Play upload:

1. Host the website and API on public HTTPS.
2. Publish `/privacy` and `/delete-account` on that site.
3. Create the Play listing, screenshots, and data-safety form in Play Console. See `PLAY_STORE.md`.

## Push notifications (Firebase Cloud Messaging)

The app gets native push for chat messages, approvals, alerts and job updates. Without Firebase the app still works, just without phone notifications.

1. In the [Firebase console](https://console.firebase.google.com/), add an Android app with package `com.nitya.akasavani` (or your `AKASAVANI_APP_ID`).
2. Download `google-services.json` into `mobile/android/app/`. Gradle applies the Google Services plugin only when this file exists. Keep it out of git.
3. In Firebase → Project settings → Service accounts, generate a private key. Put its JSON in the API's `FCM_SERVICE_ACCOUNT_JSON` (raw or base64) or point `FCM_SERVICE_ACCOUNT_FILE` at it.
4. Rebuild the app. After sign-in the app asks for notification permission and registers the phone with the API. Pending accounts get a push as soon as a super admin approves them.

## Shared links open the app (Android App Links)

Links such as `https://<your-site>/share?...` and `https://<your-site>/app?post=...` open in the app when it is installed.

1. The host comes from `AKASAVANI_APP_URL` (or `AKASAVANI_APP_LINK_HOST`) at build time.
2. On the website set `ANDROID_CERT_SHA256` to the app's SHA-256 signing fingerprints (Play Console → App integrity: the app signing key and the upload key, comma-separated). The site then serves `/.well-known/assetlinks.json`.
3. Check with `adb shell pm get-app-links com.nitya.akasavani` after installing from Play. The host should show `verified`.
