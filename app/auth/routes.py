"""
Authentication routes for the MLRSNet application.
"""

from datetime import datetime
from flask import Blueprint, render_template, redirect, url_for, flash, request, session, current_app
from flask_login import login_user, logout_user, login_required, current_user
from urllib.parse import urlparse as url_parse
from app import db
from app.models import User, PredictionHistory, USER_ROLES
from app.auth.password_policy import password_error

auth_bp = Blueprint('auth', __name__)


@auth_bp.route('/login', methods=['GET', 'POST'])
def login():
    """Handle user login."""
    if current_user.is_authenticated:
        return redirect(url_for('prediction.single'))

    if request.method == 'POST':
        email = request.form.get('email', '').strip().lower()
        password = request.form.get('password', '')
        remember = request.form.get('remember', False)

        if not email or not password:
            flash('Please fill in all fields.', 'error')
            return render_template('auth/login.html')

        user = db.session.query(User).filter(User.email == email).first()

        if user is None or not user.check_password(password):
            flash('Invalid email or password.', 'error')
            return render_template('auth/login.html')

        login_user(user, remember=remember)
        user.last_login = datetime.utcnow()
        db.session.commit()

        flash(f'Welcome back, {user.email}!', 'success')

        next_page = request.args.get('next')
        if next_page and url_parse(next_page).netloc == '':
            return redirect(next_page)
        return redirect(url_for('prediction.single'))

    return render_template('auth/login.html')


@auth_bp.route('/signup', methods=['GET', 'POST'])
def signup():
    """Handle user registration."""
    if current_user.is_authenticated:
        return redirect(url_for('prediction.single'))

    if request.method == 'POST':
        email = request.form.get('email', '').strip().lower()
        password = request.form.get('password', '')
        confirm_password = request.form.get('confirm_password', '')
        role = request.form.get('role', '')
        if role == 'advanced':
            role = 'researcher'

        # Validation
        if not email or not password or not confirm_password:
            flash('Please fill in all fields.', 'error')
            return render_template('auth/signup.html')

        if role not in USER_ROLES:
            flash('Please select a user role.', 'error')
            return render_template('auth/signup.html')

        if password != confirm_password:
            flash('Passwords do not match.', 'error')
            return render_template('auth/signup.html')

        policy_error = password_error(password)
        if policy_error:
            flash(policy_error, 'error')
            return render_template('auth/signup.html')

        # Check if user already exists
        existing_user = db.session.query(User).filter(User.email == email).first()
        if existing_user:
            flash('An account with this email already exists.', 'error')
            return render_template('auth/signup.html')

        # Create new user
        user = User(email=email, role=role)
        user.set_password(password)

        try:
            db.session.add(user)
            db.session.flush()  # assigns user.id
            # A brand-new account must start with empty history. If an old
            # account with this id was deleted, its rows may still be here.
            (
                db.session.query(PredictionHistory)
                .filter(PredictionHistory.user_id == user.id)
                .delete(synchronize_session=False)
            )
            db.session.commit()
            flash('Account created successfully! Please log in.', 'success')
            return redirect(url_for('auth.login'))
        except Exception as e:
            db.session.rollback()
            flash('An error occurred. Please try again.', 'error')
            return render_template('auth/signup.html')

    return render_template('auth/signup.html')


@auth_bp.route('/logout')
def logout():
    """Handle user logout."""
    # Clear the session FIRST: logout_user() then marks the "remember me"
    # cookie for deletion. (Clearing after it erased that mark, so the
    # remember cookie logged the user straight back in.)
    session.clear()
    logout_user()
    flash('You have been logged out.', 'info')
    response = redirect(url_for('auth.login'))
    # Also delete the remember cookie explicitly with the same attributes it
    # was set with. On Hugging Face the app runs in a cross-site iframe, and
    # a deletion without SameSite=None + Secure is ignored by the browser.
    cfg = current_app.config
    response.delete_cookie(
        cfg.get('REMEMBER_COOKIE_NAME', 'remember_token'),
        path=cfg.get('REMEMBER_COOKIE_PATH', '/'),
        domain=cfg.get('REMEMBER_COOKIE_DOMAIN'),
        secure=cfg.get('REMEMBER_COOKIE_SECURE', False),
        samesite=cfg.get('REMEMBER_COOKIE_SAMESITE'),
    )
    return response