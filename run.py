"""
MLRSNet Remote Sensing Image Classification Web Application
Entry point for the Flask application.
"""

import os
from app import create_app, db
from app.models import User

def main():
    """Initialize and run the Flask application."""
    app = create_app()

    # Ensure instance folder exists
    instance_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'instance')
    os.makedirs(instance_path, exist_ok=True)

    # Initialize database
    with app.app_context():
        db.create_all()
        from app.models import ensure_role_column
        ensure_role_column()
        print("Database initialized successfully.")

    # Run the development server
    # threaded=True is essential for SSE streaming — allows the server to
    # handle the long-running XAI stream while keeping the connection alive.
    print("Starting MLRSNet Web Application...")
    print("Access the application at: http://127.0.0.1:5000")
    # use_reloader=False: the folder is synced by OneDrive, which touches
    # files and made the auto-reloader restart the server mid-request
    # ("Failed to fetch"). Restart run.py by hand after editing code.
    app.run(debug=True, host='0.0.0.0', port=5000, threaded=True,
            use_reloader=False)

if __name__ == '__main__':
    main()