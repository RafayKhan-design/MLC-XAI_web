# Testing report

Test machine: Linux x86_64, 2 vCPU, ~8 GB RAM, Python 3.13, Node v22.23.5, Google Chrome for Testing 158.0.8127.88 .
Everything below was executed against the **real Flask backend** (gunicorn, SQLite, Flask-Login
sessions, SSE streams) serving the **production build** of the React app, using the ZIP's own
files after extracting it to a fresh directory (`npm ci` → `npm run build` → server → tests).

## Read this first – what could NOT be verified

| Limitation | Consequence |
|---|---|
| **No model weights in the supplied ZIP** (`fold_1.pth` absent; git-ignored / LFS) | Predictions, accuracy and the *meaning* of heatmaps were **not** validated. For plumbing tests I generated a randomly initialised checkpoint of the same architecture **outside the project** (never shipped). Its predicted classes are meaningless (confidence ≈ 2 %). The architecture + state-dict loading path was exercised for real. |
| Test machine has ~8 GB RAM, no GPU | At the code's stock settings, Integrated Gradients (24 steps ≈ 240 MB each) got the worker **OOM-killed**. To exercise the pipeline I used a launcher shim *outside the project* that caps IG steps at 8. The shipped code is unchanged. Researcher XAI therefore needs a larger machine (README §16). The GPU code path (`TORCH_DEVICE=cuda`, SHAP `GradientExplainer`) was not run. |
| No Groq API key / outbound network | The AI-written explanation path (`source: ai`, `ai-vision`) was not run; only the measured/rule-based text was observed. |
| Sandbox blocks Unsplash and Google Fonts | The real Earth photo never loaded here, so only the fallback gradient and the code path were checked. Inter/Manrope fell back to system fonts in screenshots. |
| Chrome only | Firefox/Safari and real phones/tablets were not used; responsive checks used Chrome viewports (320–1366 px). |
| New interaction features were tested with Chrome automation | Drag-and-drop and paste were simulated with synthetic `DragEvent`/`ClipboardEvent` objects (not a real OS drag); Ctrl+scroll zoom was sent through Playwright. Touch pinch-zoom is **not** implemented (use the +/- buttons on phones). The PDF was inspected as rendered pages; Acrobat/Preview rendering was not checked. The globe was only checked for drawing/animation, not for frame rate on low-end hardware. |
| Password policy vs. existing accounts | The login screen enforces the new policy too, so an account created earlier with a weaker password cannot sign in through the UI (the backend login is unchanged). No password-reset exists (see below). |
| Forgot-password | Not implemented: the backend has no such endpoint and none was invented. |

## Results

### Backend API – `tests/smoke_api.py`: **44 / 44 passed**
SPA fallback on 4 client routes and `/api/*` not swallowed · signup validation (short password, mismatch, duplicate) · **password policy: 8 blank spaces, no uppercase, no lowercase, no number, no special character, a space inside, >64 characters are each rejected** and create no account ·
both roles created · wrong password rejected · history requires login · General user: SSE `result`→`done`, **no** XAI events,
sync endpoint `xai: null` · invalid extension / corrupt image / >5 batch images rejected (400) · batch with one bad file
(2 results + 1 error) · history list / delete one / 404 on missing / clear · dashboard statistics + email + role + per-prediction `items` ·
Researcher: **9 distinct heatmaps** with images + explanations + `xai_explanations` + `done` · researcher batch (XAI for each of 2 images) · logout invalidates the session.

### Browser end-to-end – `tests/e2e_ui.py`: **314 / 314 passed**
- All 11 public routes render (incl. 404 page); logged-out access to a protected route redirects to /login.
- Login: both roles land on the Home screen (`/home`); client validation, backend error shown; signup: mismatch rejected, success redirect; session persists across reload.
- Researcher: top navbar shows Explainability + Performance; GIF and >10 MB rejected client-side; preview; classify → result + **9 heatmaps**;
  report download; Explainability Workspace (original image still renders, method switch, heatmap PNG download);
  Model Performance (the "Inference configuration" block is gone); history; batch of 2 images × 9 heatmaps; Analytics charts; workspace home; **prediction history appears only on the History page** (asserted absent on Home, Classify, Batch and Analytics, present on History); delete one / clear all; profile
  (email from backend, role); theme toggle + persistence; sign out locks protected routes again.
- General user: Explainability/Performance hidden in the navbar, `/explain` and `/performance` gated, classification returns **no heatmaps**.
- Responsive: 8 routes × 3 viewports (390×844, 820×1180, 1280×720): no horizontal overflow; mobile navigation menu opens with all links.
- Intro animation: plays on a fresh load (title + Skip button), ends by itself, is not replayed on in-app navigation, replays on refresh, Skip restores page scrolling, and is skipped under reduced motion. (Other tests set `xai-skip-intro` so the overlay doesn't block clicks.)
- **Scan-and-reveal:** scan overlay appears while analysing and clears when all heatmaps are in.
- **Linked heatmaps:** crosshair appears on all 9 maps at an identical position (read-out shows the coordinates); Ctrl+scroll zoom and drag-pan give the same transform on all 9; reset works; the crosshair can be switched off; Explainability Studio "All nine" view shows 9 maps with a shared crosshair.
- **PDF report:** downloads from Classify and from the Studio; the file is a valid one-page A4 PDF (page count read from the PDF, pages rasterised and inspected by eye); the General User report has no heatmaps.
- **Drop / paste / palette:** synthetic drag-and-drop shows the overlay, a dropped or pasted image opens Classify with its preview, two images open Batch with both queued; Ctrl+K opens the palette, typing + Enter navigates, Esc closes it; Researcher pages are not offered to General Users.
- **Guided tour:** starts by itself on a new account's first login, spotlights its targets, walks 6 steps, does not return after completion, can be replayed, Esc skips it, and stays inside a 390 px phone viewport.
- **Landing hero:** globe canvas is drawn and animating (frames differ), is a still frame under reduced motion; benchmark numbers count up to 46 / 98.37 / 98.47.
- **Password policy (UI):** login rejects 8 blank spaces and `password1` with the specific unmet rules; empty password asks for a password; signup shows only the rules the password currently breaks, one message per rule directly under the password field, updating as you type (nothing shown while the field is untouched); the strength label can only reach Strong when every rule is met; 8 blank spaces are rejected with the five specific errors under the field while staying on `/signup`.
- **Branding / rename:** the brand mark is a satellite icon (login page + navbar); "Dashboard" is gone from the navigation, "Analytics" is present, the page title is Analytics, and `/dashboard` redirects to `/analytics`.
- **Analytics interactivity:** three charts render; the min-confidence slider and time-range buttons add chips and recompute the KPIs; **Clear all** restores the totals; clicking a class bar and a confidence column on the canvas creates cross-filter chips; donut view with a clickable legend; accessible table view; timeline metric toggle; chart PNG download. (Multi-class layouts were also inspected in screenshots using a temporary, test-only response override of `/api/dashboard`; nothing of that is part of the product.)
- **Sizing / responsive:** the whole UI is scaled down (root font-size 14 px on laptops, 15 px on phones). The nine heatmap cards on Classification and in the Studio's All-nine view are ≤ 305 px wide and the Studio's Compare panes ≤ 405 px at 1366×900 (they were ~410 / ~640 px). Sixteen pages × six viewports (320, 390, 820, 1024, 1366, 1920 px) are checked for horizontal overflow and for any element poking past the right edge; the navigation menu opens on every viewport below 1024 px.
- **Navbar:** at 1280, 1366 and 1600 px the Researcher navigation items do not collide with the search button.
- Dev mode (`npm run dev` + Vite proxy to Flask): signup → login → analytics → profile worked, no page errors.
- Console/network: no page errors. Console errors seen were the sandbox blocking external fonts/images, plus one `ERR_TUNNEL_CONNECTION_FAILED` for a `/login` sub-resource request from the sandbox's egress proxy (it did not affect any check).

### Build
`npm ci`: 0 vulnerabilities · `npm run build`: succeeds (2045 modules) · `python app.py` launcher boots, loads the model, serves.

## Issues found and fixed during this work

| # | Issue | Fix |
|---|---|---|
| 1 | Explainability Workspace showed a **broken original image** after navigating from Classification (a `blob:` URL was revoked on unmount) | Preview is now stored as a durable data URL (`ClassificationPage.jsx`, `utils/download.js`) |
| 2 | React build could not be served by Flask (production needed a separate static server) | `app/spa.py` (+3 lines in `app/__init__.py`); original Jinja UI remains the fallback |
| 3 | Signed-in email lived only in `localStorage` – wrong after clearing storage / on another browser | `/api/dashboard` now also returns `email` (additive); frontend uses it |
| 4 | Hot-linked Earth image had no fallback (broken icon + alt text on an empty panel) | `RemoteImage` falls back to a gradient; image can be bundled via `src/assets/earth-satellite.jpg` |
| 5 | Public header overflowed horizontally on phones (≤ 390 px; worse at 360) | Theme switch moved into the mobile menu below `sm` |
| 6 | Missing favicon (404 on every page load) | `public/favicon.svg` |
| 7 | Sidebar had a scroll panel and clipped "Account Settings" on short screens | Replaced by a sticky top navbar (hamburger menu below 1280 px) – no scroll panel |
| 8 | Easy to keep serving a stale `frontend/dist` after updating (old UI still shown) | `app/spa.py` prints a `[spa] WARNING` at start-up when `dist` is older than `src` |
| 9 | Post-login landed on Classify; prediction lists were repeated on Home, Dashboard, Classify and Batch; Performance page had a technical "Inference configuration" card | Login now lands on `/home` (a deep-link redirect still wins); recent/history lists removed everywhere except `/history`; the card was removed |
| 10 | The new Search button collided with the last navigation item ("Performance") at 1280–1366 px (found by the new navbar test) | Search is icon-only below 1536 px and navigation icons are shown only at ≥ 1536 px |
| 11 | No password rules: 8 blank spaces were accepted as a password | Server-side policy (8–64 chars, upper, lower, number, special, no spaces) + per-rule error messages under the password field on signup and login |
| 12 | Explainability Studio / Classification heatmap cards were far too large (up to ~640 px per pane) and the whole UI was scaled too big; the Home action buttons overflowed a 320 px screen by 16 px (found by the new multi-viewport test) | Cards capped and centred, site scale reduced via root font-size, action wrapper allowed to wrap |

## Findings that were deliberately NOT changed

- **Memory hungry XAI** (see above). It is in the existing XAI code, which was to be preserved; documented instead.
- **On CPU the "SHAP" map is computed with Integrated Gradients** (existing behaviour: `GradientExplainer` runs only on GPU).
- The bundled `instance/mlrsnet.db` held a real account; it was excluded from the ZIP.
- Role names: backend/UI use *General User* / *Researcher* (the brief's Simple / Advanced).
