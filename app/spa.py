"""
Optional: serve the built React frontend (frontend/dist) from Flask.

Added during the React migration. It changes no existing route or response:

* It only activates when frontend/dist/index.html exists and SERVE_REACT is not
  set to 0. With no build present, Flask keeps rendering the original Jinja
  templates exactly as before.
* Only browser page navigations (GET requests that accept text/html) and
  requests for files that exist inside frontend/dist are intercepted. Every
  /api/* call, every form POST, and the /auth/logout redirect reach the
  original Flask view untouched.

During development you do not need this: `npm run dev` (Vite) proxies /api and
/auth to Flask. See README.md.
"""

import os
from pathlib import Path

from flask import request, send_from_directory

DIST_DIR = Path(__file__).resolve().parent.parent / 'frontend' / 'dist'

# Paths that must always go to the original Flask views.
_PASSTHROUGH_PREFIXES = ('/api/', '/static/')
_PASSTHROUGH_EXACT = ('/auth/logout',)


def spa_enabled():
    if os.environ.get('SERVE_REACT', '1').strip().lower() in ('0', 'false', 'no', 'off'):
        return False
    return (DIST_DIR / 'index.html').is_file()


def _warn_if_stale():
    """Tell the developer when the served build is older than the source."""
    try:
        built = (DIST_DIR / 'index.html').stat().st_mtime
        src_dir = DIST_DIR.parent / 'src'
        newest = max((p.stat().st_mtime for p in src_dir.rglob('*') if p.is_file()), default=0)
        if newest > built + 1:
            print('[spa] WARNING: frontend/src is newer than frontend/dist, so Flask is '
                  'serving an OLD build. Run "npm run build" in frontend/ and hard-refresh '
                  '(Ctrl+F5).', flush=True)
    except OSError:
        pass


def register_spa(app):
    """Attach the React build to the app (no-op when there is no build)."""
    if not spa_enabled():
        return False
    _warn_if_stale()

    @app.before_request
    def serve_react():
        if request.method not in ('GET', 'HEAD'):
            return None
        path = request.path
        if path.startswith(_PASSTHROUGH_PREFIXES) or path in _PASSTHROUGH_EXACT:
            return None

        # Built assets (JS/CSS/images) and other files that exist in dist/.
        rel = path.lstrip('/')
        if rel:
            candidate = (DIST_DIR / rel).resolve()
            if DIST_DIR.resolve() in candidate.parents and candidate.is_file():
                return send_from_directory(DIST_DIR, rel)

        # Client-side routes: any page navigation gets the React shell.
        if 'text/html' in (request.headers.get('Accept') or ''):
            return send_from_directory(DIST_DIR, 'index.html')
        return None

    return True
