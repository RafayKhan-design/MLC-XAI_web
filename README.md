---
title: MLRSNet XAI
emoji: 🛰️
colorFrom: blue
colorTo: green
sdk: gradio
sdk_version: 6.31.0
python_version: "3.12"
app_file: app.py
pinned: false
short_description: Remote sensing scene classification (46 classes) with XAI
---

# MLRSNet – XAI Land Recognition

**Explainable deep learning for multiclass land-use / land-cover recognition.**
Upload aerial or satellite imagery; the app predicts one of the 46 MLRSNet scene
classes and, for Researcher accounts, streams nine explainability heatmaps with a
plain-language explanation of each.

The UI is a React + Vite application (built from the supplied Figma design code)
talking to the original Flask backend. The original Jinja/HTML/JS UI is kept and
still works as a fallback when the React app has not been built.

---

## 1. Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 6, React Router 7, Tailwind CSS 4, Framer Motion, Lucide React, Chart.js, jsPDF (PDF report, loaded on demand) |
| Backend | Flask 3, Flask-Login (cookie sessions), Flask-SQLAlchemy, bcrypt, gunicorn |
| ML / XAI | PyTorch (EfficientNet-B3 + ASGR2D / DDFSG2D / HMCA2D), custom attribution code in `app/explainability/xai.py`, SHAP, LIME, OpenCV |
| Storage | SQLite (`instance/mlrsnet.db`) – any SQLAlchemy URL via `DATABASE_URL` |
| Streaming | Server-Sent Events for classification + heatmaps |

## 2. Project structure

```
.
├── app/                    Flask backend (unchanged except the 2 documented additions below)
│   ├── auth/               /auth/login, /auth/signup, /auth/logout (form posts + session cookie)
│   ├── prediction/         /api/classify[/stream], /api/batch[/stream], /api/history, /api/dashboard
│   ├── explainability/     xai.py (9 methods), explanations.py (per-heatmap text, optional Groq)
│   ├── utils/              model_loader.py, preprocessing.py
│   ├── models.py, config.py, __init__.py
│   └── spa.py              NEW – serves frontend/dist from Flask when built (warns if the build is stale)
├── app.py                  Production launcher (gunicorn; used by Hugging Face Spaces)
├── wsgi.py                 WSGI entry point (creates tables, preloads model)
├── run.py                  Local dev server (Flask debug server on :5000)
├── frontend/               React + Vite application
│   ├── src/
│   │   ├── components/     layout/ (Public + Workspace shells), common/, history/
│   │   ├── pages/          one file per screen
│   │   ├── routes/         AppRoutes.jsx, ProtectedRoute.jsx (auth + Researcher gating)
│   │   ├── context/        AuthContext, ThemeContext
│   │   ├── services/       api.js, authService.js, classificationService.js, historyService.js
│   │   ├── data/           platformData.js (class names, XAI method copy, imagery)
│   │   └── assets/         drop earth-satellite.jpg here (see §10)
│   ├── public/favicon.svg
│   └── vite.config.js      dev proxy: /api and /auth → http://127.0.0.1:5000
├── templates/ static/      Original Jinja/HTML/CSS/JS UI (fallback, still functional)
├── model_saved/MLRSNet/    put fold_1.pth here (see §9)
├── design_reference/       Figma-exported App.tsx + index.css (reference only)
├── tests/                  smoke_api.py (backend) and e2e_ui.py (browser)
├── docs/TESTING_REPORT.md  What was tested, what passed, what could not be tested
├── requirements.txt        Python dependencies (pinned – do not upgrade torch blindly)
└── .env.example
```

## 3. Prerequisites

- Python 3.12+ (the Space config pins 3.12; verified on 3.13) and `pip`
- Node.js 20+ and npm
- The trained weights file `fold_1.pth` (see §9)
- **RAM: plan for ≥ 16 GB for Researcher (XAI) use on CPU.** See §16 – this was measured.

## 4. Backend installation

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

`requirements.txt` pulls the CPU-only PyTorch wheel from the PyTorch CPU index. The pins
are deliberate – do not upgrade torch/torchvision/numpy/shap without re-testing the model.

## 5. Environment configuration

```bash
cp .env.example .env     # then edit; .env is git-ignored
```

At minimum set `SECRET_KEY`. `GROQ_API_KEY` is optional (AI-written heatmap explanations;
without it the measured rule-based text is shown). All variables are documented in
`.env.example`.

## 6. Database setup

Nothing to run by hand. `wsgi.py` / `run.py` call `db.create_all()` and
`ensure_role_column()` on start-up, creating `instance/mlrsnet.db` on first launch.
Older databases are migrated automatically (adds the `role` column; maps the legacy
`advanced` role to `researcher`).

> The database that came with the original ZIP contained a real user account, so it is
> **not** included in this package. Register again after first start.

## 7. Run the application

### Option A – single process (production-style): Flask serves the built React app

```bash
cd frontend && npm install && npm run build && cd ..
python app.py                  # gunicorn on http://0.0.0.0:7860  (PORT env var changes it)
```

### Option B – development (hot reload)

```bash
# terminal 1 – backend on :5000
python run.py

# terminal 2 – frontend on :5173 (proxies /api and /auth to Flask)
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 (dev) or http://localhost:7860 (option A).

If `frontend/dist` does not exist (or `SERVE_REACT=0`), Flask serves the original Jinja UI
exactly as before.

## 8. API configuration

The frontend never hard-codes a backend URL: every call is same-origin
(`/api/...`, `/auth/...`) with cookies (`credentials: 'include'`). In development Vite
proxies those paths to `http://127.0.0.1:5000` (edit `frontend/vite.config.js` to change).
For a separate-origin deployment put both behind one reverse proxy.

Backend contract used by the React app (all pre-existing routes):

| Route | Method | Purpose |
|---|---|---|
| `/auth/signup` | POST (form: email, password, confirm_password, role) | Register; role = `general` or `researcher`. Enforces the password policy (section 12b) |
| `/auth/login` | POST (form: email, password, remember) | Start session cookie |
| `/auth/logout` | GET | End session |
| `/api/dashboard` | GET | Stats **and** session probe (`success`, `is_researcher`, `email`); also `items` (class, confidence, time of each saved prediction) for the Analytics page |
| `/api/classify/stream` | POST multipart `file` | SSE: `result` → `xai`×9 → `xai_explanations` → `done` |
| `/api/classify` | POST multipart `file` | Non-streaming fallback |
| `/api/batch/stream` | POST multipart `files` (≤5) | SSE per image: `image_result`, `xai`, `xai_explanations`, `image_error`, `done` |
| `/api/history` | GET `?limit=` / DELETE | List / clear (latest 30 kept per user) |
| `/api/history/<id>` | DELETE | Delete one |

### Mobile app API (Flutter)

JSON endpoints for the mobile app, in `app/auth/api_routes.py` (the web UI still uses `/auth/*`):

| Route | Method | Result |
|---|---|---|
| `/api/auth/login` | POST `{email, password}` | 200 `{user}` + session cookie, 401 on bad credentials |
| `/api/auth/register` | POST `{email, password, role}` | 201 `{user}`, 400 (policy / role), 409 (email exists) |
| `/api/auth/logout` | POST | 200 |
| `/api/auth/me` | GET | 200 `{user}` or 401 |
| `/api/health` | GET | 200 `{"status":"ok"}` (no login) |

Role names: the app sends/receives `basic` / `advanced`; they map to the stored `general` / `researcher`.
Any unauthenticated `/api/*` request returns JSON `401` instead of redirecting to the HTML login page
(page routes still redirect).

**Testing with a phone on the same Wi-Fi:** run `python run.py` (port 5000, all interfaces), allow inbound
TCP 5000 in the firewall, and check `http://<PC-IP>:5000/api/health` in the phone's browser.

**Production:** use HTTPS, set a fixed `SECRET_KEY`, a persistent `DATABASE_URL` and provide the model
weights (see `.env.example`). Do not expose `run.py`, which runs in debug mode.

## 9. Model and weights

Expected at `model_saved/MLRSNet/fold_1.pth` (a plain `state_dict` of
`MLRSNetModel`). **The ZIP this project was completed from did not contain the weights**,
so they are not in this package either. Either copy the file there, set `MODEL_PATH`, or
set `MODEL_URL` so the server downloads it on first start. Without it the server starts
and every classification returns `Model not loaded`.

## 10. The Earth satellite imagery

The original landing page used this Unsplash photo as its hero background (it was
hot-linked, never stored in the repo):
`https://images.unsplash.com/photo-1446776653964-20c1d3a81b06?w=1200&h=800&fit=crop`.
The React app uses exactly that image. To bundle it (recommended for offline/air-gapped
use), save it as `frontend/src/assets/earth-satellite.jpg` (`.jpeg`, `.webp`, `.png` also
work) and rebuild – it is picked up automatically. If the image cannot load, the pages fall
back to a dark geospatial gradient instead of a broken-image icon.

### Intro animation

Every full page load or refresh opens with a short (~3 s) animated intro: a satellite orbits a rotating
Earth while a scan sweep and land-cover labels (decorative, not predictions) play over it and the status
line walks through *acquire → classify → explain*. It does not replay on in-app navigation. Click, Esc, Enter
or **Skip intro** dismisses it, and it is skipped for visitors who prefer reduced motion. To disable it
for yourself or in automated tests run `localStorage.setItem('xai-skip-intro','1')` in the browser console
(source: `frontend/src/components/common/IntroSplash.jsx`).

## 11. User roles

The backend stores two roles; the React UI shows them as **General User** and
**Researcher** (the "Simple" / "Advanced" users in the project brief).

| | General User (`general`) | Researcher (`researcher`) |
|---|---|---|
| Sign up, log in, history, Analytics | ✔ | ✔ |
| Single + batch classification, top-5, confidence | ✔ | ✔ |
| Nine XAI heatmaps + explanations (single and batch) | – (server sends none) | ✔ |
| Explainability Workspace, Model Performance pages | gated | ✔ |

Role is enforced by the backend (`current_user.is_researcher`); the UI gating is only for
convenience. No Admin role exists.

## 12. Classification workflow

1. Choose a PNG/JPG (≤ 10 MB; batch ≤ 5 images) – validated client-side and again by the backend.
2. Preview → **Classify Image** → upload + SSE stream starts.
3. Predicted class, confidence ring, top-5 appear immediately; the prediction is saved and listed only on the **History** page. After signing in you land on the Home screen.
4. Researchers see the nine heatmaps arrive one by one, each with its explanation, compare mode,
   lightbox, PNG download and a JSON report; the Explainability Workspace offers a blend slider.

### Sizing and responsiveness

- **Site scale:** Tailwind sizes are rem-based, so the whole UI scales from one value in `frontend/src/styles/index.css`:
  15 px on phones (readable), **14 px from 768 px up** (about 12 % smaller than the browser default), 15 px at ≥ 1920 px and 17 px at ≥ 2560 px.
  To make everything bigger or smaller, change those four `font-size` values.
- **Heatmap cards:** the nine-heatmap grids (Classification, Explainability Studio "All nine") are capped at about 300 px per card and centred;
  the Studio's Compare view is capped at about 400 px per pane (also limited by screen height, so a card never fills more than about half of a short laptop screen).
  They use the full width on phones and tablets.
- Checked for horizontal overflow and clipped content at 320, 390, 820, 1024, 1366 and 1920 px on every public and workspace page.

### Analytics page (formerly "Dashboard")

Route `/analytics` (the old `/dashboard` URL redirects there). It shows your latest 30 saved predictions:

- **Filters:** time range (All / 7 days / 24 h) and a minimum-confidence slider; every active filter is a removable chip with **Clear all**.
- **Click to cross-filter:** click a class bar / donut slice / legend row, a confidence column, or a day on the timeline – the other charts, the four KPI numbers (which count to their new values) and the "most frequent class" line all update; unselected marks dim.
- **Views:** class chart as Bars, Donut or an accessible Table; timeline as predictions per day or average confidence per day (crosshair + tooltip with the top classes of that day).
- **Tooltips** on every chart (counts, share, average confidence, top classes).
- Class colours follow the class, not its rank, so filtering never repaints a class. Palette checked with the dataviz validator (light and dark); the light-mode low-contrast warning is covered by the legend labels and the table view.

### 12b. Password policy

Enforced on the server at sign-up (`app/auth/password_policy.py`) and mirrored in the UI (`frontend/src/utils/passwordPolicy.js`):
8–64 characters, at least one uppercase letter, one lowercase letter, one number and one special character, and **no spaces**
(64 is the maximum because bcrypt only uses the first 72 bytes). On the sign-up page, only the rules the password currently breaks are listed, one message each, directly under the
password field (updating as you type; nothing is shown while the field is empty), plus a strength meter. The login page
applies the same rules before sending the request and shows the broken ones under the password field.

> **Existing accounts:** the *login screen* blocks passwords that do not meet the policy, so an account created earlier with a weaker
> password cannot sign in through the UI until its password is changed. The backend `/auth/login` itself is unchanged and still accepts
> any stored password. To relax the UI check, make `validatePassword` in `LoginPage.jsx` only test for a non-empty password.

### Interaction extras

| Feature | How it works |
|---|---|
| **Scan-and-reveal** | While an image is analysed, a satellite-style scan line sweeps over it. The confidence ring, percentages and top-5 bars count up; each heatmap fades in over the original as it streams in. |
| **Linked heatmaps** (Researcher) | Hover any heatmap and a crosshair appears at the same spot on all nine. Zoom (Ctrl/⌘ + scroll, or the +/- buttons) and drag-to-pan are shared. The Explainability Studio adds an **All nine** contact-sheet view with the same linked behaviour. |
| **PDF report** | **PDF report** on a result (and in the Studio) builds a one-page A4 PDF in the browser (jsPDF, loaded on demand): original image, class, confidence, top-5 and – for Researchers – the nine heatmaps with their explanations. General Users get the same page without heatmaps. JSON export is still available. |
| **Guided tour** | Shown once per account per browser on the first visit to Home (6 steps). Replay it with **Take a tour** on Home or from the command palette. |
| **Drop / paste anywhere** | Drag an image onto any workspace page or paste one from the clipboard. One image opens Classify, several (max 5) open Batch; press the Classify button to start. |
| **Command palette** | **Ctrl/⌘ + K** (or the search button in the header): jump to any page or run an action (upload, theme, tour, sign out). Researcher-only pages are only offered to Researchers. |
| **Landing hero** | A slowly rotating globe with an orbiting satellite (drag to spin) and counting-up headline numbers taken from the verified benchmark values. The globe and its class labels are decorative – the labels are class names, not model predictions. With reduced-motion enabled the globe is a still image. |

## 13. XAI methods

Saliency · Gradient × Input · DeepLIFT · Integrated Gradients · SmoothGrad · SHAP · Score-CAM ·
Occlusion · LIME – all implemented in `app/explainability/xai.py` and untouched. Note (existing behaviour): the
SHAP heatmap uses SHAP's `GradientExplainer` only on a GPU; on CPU it is computed with Integrated Gradients.

## 14. Tests

```bash
# backend smoke test against a running server (use a disposable DATABASE_URL)
python tests/smoke_api.py http://127.0.0.1:5000

# browser end-to-end (needs: pip install playwright pillow && playwright install chromium)
python tests/e2e_ui.py http://127.0.0.1:5000
```

Results of the run performed for this delivery are in `docs/TESTING_REPORT.md`.

## 15. Changes made to the backend (minimal, additive)

1. `app/spa.py` + 3 lines in `app/__init__.py` – serves `frontend/dist` when it exists. Only page
   navigations (GET + `Accept: text/html`) and files that exist in `dist/` are intercepted;
   `/api/*`, `/static/*`, `/auth/logout` and all POSTs reach the original views. Disable with `SERVE_REACT=0`.
2. `app/prediction/routes.py` – `/api/dashboard` additionally returns `"email"` (used so the profile/header
   show the right account after a reload) and `"items"` (class, confidence, timestamp per saved prediction; powers the Analytics cross-filtering). No existing field changed.
3. `app/auth/password_policy.py` (new) + `app/auth/routes.py` – the sign-up route now applies the password policy instead of the old length-only check. Login is unchanged.

No model, classification, XAI, authentication, database or weight file was modified.

## 16. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Model not loaded: Model weights not found…` | Put `fold_1.pth` in `model_saved/MLRSNet/` or set `MODEL_PATH` / `MODEL_URL` (§9). |
| Researcher stream stops after a few heatmaps; log shows `Worker … was sent SIGKILL! Perhaps out of memory?` | The server ran out of RAM. With default settings Integrated Gradients pushes 24 interpolated images through EfficientNet-B3 with backprop at once. Measured here: ≈ 240 MB per step, worker RSS plateaus ≈ 4.5 GB even with the steps capped at 8, and stock settings were OOM-killed on an 8 GB machine. Use ≥ 16 GB RAM, or a GPU (`TORCH_DEVICE=cuda`). |
| I updated the project but still see the old UI (e.g. the old sidebar) | Flask serves whatever is in `frontend/dist`. Run `npm run build` in `frontend/` again, restart Flask and hard-refresh (Ctrl+F5). Flask prints a `[spa] WARNING` at start-up when `dist` is older than `src`. |
| Blank page / 404 on refresh at `/analytics` in production | `frontend/dist` missing → run `npm run build`; or you are serving `dist` from another static server that lacks an SPA fallback. |
| Logged out on every server restart | Set a fixed `SECRET_KEY`. |
| Login works but API calls return the login page | Cookie not sent: use one origin (Vite proxy or Flask), not two ports. |
| Hero image shows a gradient | The Unsplash URL is unreachable from that machine – bundle the image (§10). |
| Fonts look different offline | Inter/Manrope load from Google Fonts; they fall back to system sans offline. |
| `npm run build` warns about chunk size | The Analytics chunk includes Chart.js; harmless. |
| On Hugging Face Spaces the old UI appears | `frontend/dist` is git-ignored. Remove `dist/` from `.gitignore` (or build in your Space) so the React app is present. |
