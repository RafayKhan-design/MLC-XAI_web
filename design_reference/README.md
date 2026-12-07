# Design reference (Figma export)

`App.tsx` and `index.css` are the code files exported from the Figma design.
They are kept unchanged as the visual source of truth and are **not** part of
the build.

How they map into the running app (`frontend/src`):

| Design reference | Implemented in |
|---|---|
| `index.css` tokens (`--bg`, `--surface`, `--accent`, … dark/light) | `styles/index.css` (same tokens, plus focus/skeleton styles) |
| Workspace shell | `components/layout/WorkspaceLayout.jsx` – the Figma sidebar was replaced by a top navbar (hamburger menu below 1280 px) at the project owner's request |
| Public header/footer | `components/layout/PublicLayout.jsx` |
| Metric cards, architecture pipeline | `components/common/MetricCards.jsx`, `ArchitecturePipeline.jsx` |
| Dashboard / Classification / Batch / Explainability / History / Performance / Account | `pages/*.jsx` |
| Login / Register split layout | `pages/LoginPage.jsx`, `pages/SignupPage.jsx` |

Deliberate differences: the sidebar became a top navbar; the prototype's mock data, "Simple/Advanced preview" switcher
and its "Forgot Password" screen are not implemented — the real backend has real
accounts and no password-reset endpoint.
