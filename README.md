# Gio Helper

Gio ATS beside LinkedIn: a Chrome side panel where you talk with Gio. A strip under the header says where you are (on a profile: the person and whether they are already in Gio, with their jobs and Gio Fit; a chevron opens Add to job, the talent pool, the resume PDF and contact details). Below it, the conversation: tag a job with @ and Gio gets its details, pipeline and candidates; ask for a shortlist and Gio searches, picks and shows a list card you can save to a job and stage; Gio asks before spending credits or adding more than five people. Later (phase 2 and 3) Gio works the browser for you.

This replaces the old "GoGio – LinkedIn Companion" (`chrome-helper-hub`). It keeps that extension's identity (the `key` in `public/manifest.json`), so the Chrome Web Store listing updates in place.

## How it's built

- Manifest V3, side panel (`sidepanel.html`), service worker (`src/background`), React 18, Tailwind 3 with Gio ATS's tokens (`tailwind.config.ts`, `src/sidepanel/index.css`).
- The service worker is the only place that holds a session. The panel asks it for work through `askWorker` (`src/lib/messages.ts`) and never sees a token.
- Signing in: the worker opens `app.gogio.io/chrome-oauth/start?v=2` in Chrome's sign-in window; the ATS answers with a one-time code (`chrome-extension-session`) that the worker trades for a session of its own, kept in `chrome.storage.local` and refreshed on demand (`src/background/session.ts`).
- Gio's data comes through the ATS's `chrome-extension-api` (`callApi` in `src/background/index.ts`): one POST per action (`me`, `read_profile`, `lookup`, `jobs`, `stages`, `add`, `resume`, `contact_details`, `find_create`, `find_run`). The conversation is the ATS's `helper-agent` (`start`, `message`, `step`, `note`, `stop`, `get`, `list`); one thread per panel, kept across tabs, resumed on open (`src/sidepanel/thread/useThread.ts`). Words and rules in `src/lib/thread.ts` (tests in `test/threadWords.test.ts`).
- The LinkedIn page is read by a content script (`src/content/linkedin.ts`, built on its own as a classic script by `vite.content.config.ts`): the profile's sections by their anchors, as text. Gio's extraction model turns the text into a person; there are no CSS selectors to break.
- LinkedIn's Save to PDF: the worker catches the finished download (`chrome.downloads`), the panel offers it, and the tab fetches the file itself; or drop a PDF in the panel.
- The name and logo are Gio Helper's (`public/brand/`, the mark on a noir square in `public/icons/`).

## Working on it

```bash
npm install
npm run build        # dist/
npm test             # pure helpers, node:test
npm run lint
npm run zip          # gio-helper-<version>.zip for the Web Store
```

Load `dist/` at `chrome://extensions` (Developer mode, Load unpacked). Bump `version` in `public/manifest.json` before a release.

Rules: `CLAUDE.md` in `virgilioappio` governs motion, feel and robustness; the panel uses its tokens and primitives.
