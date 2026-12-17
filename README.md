# Gio for Chrome

Gio ATS beside any page: a Chrome side panel that adds people from LinkedIn, finds contact details, asks Gio, and (phase 3) lets Gio work the browser for you.

This replaces the old "GoGio – LinkedIn Companion" (`chrome-helper-hub`). It keeps that extension's identity (the `key` in `public/manifest.json`), so the Chrome Web Store listing updates in place.

## How it's built

- Manifest V3, side panel (`sidepanel.html`), service worker (`src/background`), React 18, Tailwind 3 with Gio ATS's tokens (`tailwind.config.ts`, `src/sidepanel/index.css`).
- The service worker is the only place that holds a session. The panel asks it for work through `askWorker` (`src/lib/messages.ts`) and never sees a token.
- Signing in: the worker opens `app.gogio.io/chrome-oauth/start?v=2` in Chrome's sign-in window; the ATS answers with a one-time code (`chrome-extension-session`) that the worker trades for a session of its own, kept in `chrome.storage.local` and refreshed on demand (`src/background/session.ts`).
- Gio's data comes through the ATS's `chrome-api-gateway` (`callGateway` in `src/background/index.ts`).

## Working on it

```bash
npm install
npm run build        # dist/
npm test             # pure helpers, node:test
npm run lint
npm run zip          # gio-for-chrome-<version>.zip for the Web Store
```

Load `dist/` at `chrome://extensions` (Developer mode, Load unpacked). Bump `version` in `public/manifest.json` before a release.

Rules: `CLAUDE.md` in `virgilioappio` governs motion, feel and robustness; the panel uses its tokens and primitives.
