# End-to-end tests (Playwright)

## Run

From the `frontend` directory:

```bash
npm run test:e2e
```

Playwright starts the Next.js dev server using `playwright.config.ts` unless one is already running.

## What is covered

- Public landing and sign-in page smoke checks
- Redirect when visiting `/app` while logged out
- CI runs this suite in the Playwright GitHub Actions job

## Full login flow

Tests that sign in with a real account are **not** included in the default suite. To exercise password or OTP login end-to-end you need:

- A running backend (`backend` on the API URL in `NEXT_PUBLIC_API_URL`, default `http://localhost:5000/api`)
- Valid user credentials in that database

You can add a focused spec locally with `storageState` or env-based credentials; do not commit secrets.