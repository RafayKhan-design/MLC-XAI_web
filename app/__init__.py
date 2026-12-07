"""
Flask application factory and configuration.
"""

import os
from flask import Flask
from flask_login import LoginManager
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
login_manager = LoginManager()

def create_app():
    """Create and configure the Flask application."""
    # Adjust the template and static folder paths to point to the root directories
    project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    template_dir = os.path.join(project_root, 'templates')
    static_dir = os.path.join(project_root, 'static')
    app = Flask(__name__, template_folder=template_dir, static_folder=static_dir, instance_relative_config=True)

    # Load configuration
    from app.config import Config
    app.config.from_object(Config)

    # Behind the Hugging Face proxy: trust its https + host headers
    from werkzeug.middleware.proxy_fix import ProxyFix
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    # Initialize extensions
    db.init_app(app)
    login_manager.init_app(app)
    login_manager.login_view = 'auth.login'
    login_manager.login_message = 'Please log in to access this page.'
    login_manager.login_message_category = 'warning'

    # Register blueprints
    from app.auth.routes import auth_bp
    from app.prediction.routes import prediction_bp
    from app.auth.api_routes import api_auth_bp

    app.register_blueprint(auth_bp, url_prefix='/auth')
    app.register_blueprint(api_auth_bp, url_prefix='/api/auth')  # JSON auth for the mobile app
    app.register_blueprint(prediction_bp)

    @app.route('/api/health')
    def api_health():
        """Unauthenticated liveness check (test connectivity from the phone)."""
        from flask import jsonify
        return jsonify({'status': 'ok'})

    @login_manager.unauthorized_handler
    def unauthorized():
        # API clients (the mobile app) need a real 401, not a redirect to an
        # HTML login page. Page navigations keep the original behaviour.
        from flask import request, jsonify, redirect, flash
        from flask_login.utils import login_url
        if request.path.startswith('/api/'):
            # 'message' is read by the mobile app, 'error' by the web pages.
            return jsonify({
                'success': False,
                'message': 'Authentication required.',
                'error': 'Your session may have expired. Please sign in again.',
            }), 401
        if login_manager.login_message:
            flash(login_manager.login_message, login_manager.login_message_category)
        return redirect(login_url(login_manager.login_view, request.url))

    # User loader for Flask-Login
    from app.models import User

    @login_manager.user_loader
    def load_user(user_id):
        # Cookie value is "<id>:<creation time>" (see User.get_id); both must
        # match, so a cookie from before a database reset matches no account.
        try:
            uid, _, stamp = str(user_id).partition(':')
            user = db.session.get(User, int(uid))
        except (TypeError, ValueError):
            return None
        if user is None or not stamp or user.get_id() != f"{uid}:{stamp}":
            return None
        return user

    # Pages and history depend on who is logged in: never let the browser
    # cache them, or the next account on the same browser can see them
    # (e.g. via the back button or a cached /api/history response).
    @app.after_request
    def no_cache_for_user_data(response):
        from flask import request
        if request.endpoint and not request.endpoint.endswith('static'):
            response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, private'
            response.headers['Pragma'] = 'no-cache'
            response.headers['Vary'] = 'Cookie'
        return response

    # Initialize app config (create folders)
    Config.init_app(app)

    # Serve the built React frontend (frontend/dist) when it exists.
    from app.spa import register_spa
    register_spa(app)

    return app
