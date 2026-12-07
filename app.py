"""
Production entry point (used by gunicorn via app.py):

    gunicorn wsgi:app

Creates the app, makes sure the database tables exist, and loads the model
once at startup so the first request is fast.
"""

import os

from app import create_app, db

app = create_app()

with app.app_context():
    db.create_all()
    from app.models import ensure_role_column
    ensure_role_column()

    if os.environ.get('PRELOAD_MODEL', '1') == '1':
        from app.utils.model_loader import load_model
        load_model()
