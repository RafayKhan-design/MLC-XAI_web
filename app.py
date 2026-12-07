"""
Production launcher (also used by Hugging Face Spaces).

`python app.py` starts a web server on $PORT (default 7860): gunicorn on
Linux, Flask's own server on Windows (gunicorn is Linux-only). The model runs
on CPU unless TORCH_DEVICE says otherwise.

ZeroGPU refuses to start a Space unless it registers at least one
@spaces.GPU function at startup ("No @spaces.GPU function detected").
register_zerogpu() does that in a short separate process, so the Flask app
itself never imports `spaces` (which rewires PyTorch internals).
"""

import os
import subprocess
import sys

os.environ.setdefault('TORCH_DEVICE', 'cpu')

PORT = int(os.environ.get('PORT') or os.environ.get('GRADIO_SERVER_PORT') or 7860)

_ZEROGPU_REGISTER = """
import sys
# Hide PyTorch from `spaces`: its torch patching only works with CUDA builds
# (this app uses CPU-only torch) and isn't needed just to register.
sys.modules['torch'] = None

import spaces

@spaces.GPU
def zerogpu_placeholder():
    # Never called: the app runs on CPU. It only satisfies ZeroGPU's
    # startup check.
    return None

from spaces import zero
zero.startup()
print("ZeroGPU startup report sent.", flush=True)
"""


def register_zerogpu():
    """Send ZeroGPU its startup report (only on ZeroGPU hardware)."""
    if os.environ.get('SPACES_ZERO_GPU', '').lower() not in ('1', 't', 'true'):
        return
    print("Registering with ZeroGPU ...", flush=True)
    subprocess.run([sys.executable, '-c', _ZEROGPU_REGISTER], check=True)


def main():
    register_zerogpu()

    try:
        from gunicorn.app.base import BaseApplication
    except ImportError:  # Windows: gunicorn is Linux-only
        from wsgi import app
        app.run(host='0.0.0.0', port=PORT, threaded=True)
        return

    class Server(BaseApplication):
        def load_config(self):
            self.cfg.set('bind', f'0.0.0.0:{PORT}')
            # One worker (the model is ~100 MB in memory), several threads so
            # the SSE explanation streams don't block other users.
            self.cfg.set('workers', 1)
            self.cfg.set('worker_class', 'gthread')
            self.cfg.set('threads', 8)
            self.cfg.set('timeout', 600)
            self.cfg.set('accesslog', '-')

        def load(self):
            # Imported inside the worker (not before forking) so PyTorch's
            # thread pools start cleanly.
            from wsgi import app
            return app

    Server().run()


if __name__ == '__main__':
    main()
