# Play Store checklist

The Android app opens the same website as browsers. Fill the items below before the first Play upload.

## Already in the product

- Target SDK 36
- HTTPS-only release WebView
- Privacy policy page: `/privacy` (public, no login)
- Terms page: `/terms`
- Community guidelines: `/community-guidelines`
- In-app account deletion: Profile, and the public page `/delete-account`

## Play Console fields

Replace `YOUR-DOMAIN` with the public HTTPS site after it is hosted. Local and Wi-Fi addresses cannot be used in Play Console.

| Console field | Value |
|---|---|
| App name | Akasavani |
| Package name | `com.nitya.akasavani` |
| Privacy policy URL | `https://YOUR-DOMAIN/privacy` |
| Account deletion URL | `https://YOUR-DOMAIN/delete-account` |
| Ads | No |
| App access | All main features need sign-in. Give Play an approved reviewer account. New registrations stay pending until a super admin approves them. |
| Target age | 13 and older |

Store listing also needs a public support email, a short description, a full description, the 512 px icon, and phone screenshots.
- Report, hide, block, and appeal tools for user posts and chats
- Store icon source: `frontend/public/icon-512.png`

## Data safety answers

Use these when Play Console asks what the app collects.

| Data | Collected | Shared | Purpose |
|---|---|---|---|
| Name, email, phone, password | Yes | No | Account |
| Approximate or precise location | Optional | No | Local feed, likes, reports |
| Photos, videos, audio | Yes, when the user posts or chats | No | App functionality |
| Messages | Yes | No | Chat |
| App activity | Yes | No | Feed, follows, safety |
| Device IDs | Push token only, if notifications are allowed | No | Notifications |

Data is encrypted in transit on HTTPS. Users can delete the account in the app or at `/delete-account`.

## Still needed from you

1. Host the website and API on a public HTTPS domain.
2. Put that site URL in `mobile/.env` as `AKASAVANI_APP_URL`.
3. Create a release keystore and `mobile/android/keystore.properties` from `keystore.properties.example`.
4. Run `npm run aab:release` in `mobile/`.
5. In Play Console, add the listing, phone screenshots, the public privacy URL, the public delete-account URL, the support email, and the data-safety form.
