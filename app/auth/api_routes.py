"""
JSON authentication API for the Flutter mobile app.

The web UI keeps using the form-based /auth/* routes in routes.py. These
endpoints are additive: same accounts, same password policy, same session
cookie, but JSON in / JSON out and real HTTP status codes instead of HTML
redirects.

    POST /api/auth/login     {email, password}        -> 200 {user} | 400 | 401
    POST /api/auth/register  {email, password, role}  -> 201 {user} | 400 | 409
    POST /api/auth/logout                             -> 200
    GET  /api/auth/me                                 -> 200 {user} | 401

Role names: the mobile app says "basic"/"advanced", the backend stores
"general"/"researcher". The mapping lives here so neither side has to change.
"""

from datetime import datetime

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_user, logout_user

from app import db
from app.auth.password_policy import password_error
from app.models import PredictionHistory, User

api_auth_bp = Blueprint('api_auth', __name__)

# mobile role name -> stored role
_ROLE_IN = {
    'basic': 'general',
    'general': 'general',
    'advanced': 'researcher',
    'researcher': 'researcher',
}


def _role_out(user):
    return 'advanced' if user.is_researcher else 'basic'


def _user_json(user):
    return {
        'id': user.id,
        'email': user.email,
        'role': _role_out(user),
        'created_at': user.created_at.isoformat() if user.created_at else None,
        'last_login': user.last_login.isoformat() if user.last_login else None,
    }


def _error(message, status):
    return jsonify({'success': False, 'message': message}), status


def _body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@api_auth_bp.route('/login', methods=['POST'])
def api_login():
    data = _body()
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))

    if not email or not password:
        return _error('Please enter your email and password.', 400)

    user = db.session.query(User).filter(User.email == email).first()
    if user is None or not user.check_password(password):
        return _error('Invalid email or password.', 401)

    login_user(user)
    user.last_login = datetime.utcnow()
    db.session.commit()
    return jsonify({'success': True, 'user': _user_json(user)}), 200


@api_auth_bp.route('/register', methods=['POST'])
def api_register():
    data = _body()
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    role = _ROLE_IN.get(str(data.get('role', '')).strip().lower())

    if not email or not password:
        return _error('Please fill in all fields.', 400)
    if '@' not in email or len(email) > 120:
        return _error('Please enter a valid email address.', 400)
    if role is None:
        return _error('Please select a user role.', 400)

    policy_error = password_error(password)
    if policy_error:
        return _error(policy_error, 400)

    if db.session.query(User).filter(User.email == email).first():
        return _error('An account with this email already exists.', 409)

    user = User(email=email, role=role)
    user.set_password(password)
    try:
        db.session.add(user)
        db.session.flush()  # assigns user.id
        # A new account must start with empty history (see /auth/signup).
        (
            db.session.query(PredictionHistory)
            .filter(PredictionHistory.user_id == user.id)
            .delete(synchronize_session=False)
        )
        db.session.commit()
    except Exception:
        db.session.rollback()
        return _error('An error occurred. Please try again.', 500)

    return jsonify({'success': True, 'user': _user_json(user)}), 201


@api_auth_bp.route('/logout', methods=['POST'])
def api_logout():
    logout_user()
    return jsonify({'success': True}), 200


@api_auth_bp.route('/me', methods=['GET'])
def api_me():
    if not current_user.is_authenticated:
        return _error('Authentication required.', 401)
    return jsonify({'success': True, 'user': _user_json(current_user)}), 200
