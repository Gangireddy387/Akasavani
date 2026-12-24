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
