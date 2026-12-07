"""
Database models for the MLRSNet application.
"""

from datetime import datetime
from flask_login import UserMixin
from werkzeug.security import generate_password_hash, check_password_hash
from app import db

USER_ROLES = ('general', 'researcher')


def ensure_role_column():
    """Add the 'role' column to a users table made before roles existed
    (create_all() does not change existing tables). Existing accounts become
    general users."""
    from sqlalchemy import inspect, text
    columns = {c['name'] for c in inspect(db.engine).get_columns('users')}
    if 'role' not in columns:
        with db.engine.begin() as conn:
            conn.execute(text(
                "ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'general'"))
    else:
        # Migrate accounts created under the previous "Advanced User" label.
        with db.engine.begin() as conn:
            conn.execute(text(
                "UPDATE users SET role = 'researcher' WHERE role = 'advanced'"))


class User(UserMixin, db.Model):
    """User model for authentication."""

    __tablename__ = 'users'
    # Never reuse the id of a deleted account (SQLite reuses the highest id
    # otherwise), so a new account can't pick up rows left behind by an old one.
    __table_args__ = {'sqlite_autoincrement': True}

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(128), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_login = db.Column(db.DateTime)
    # 'general': classification only (single + batch), no explainability.
    # 'researcher': classification + explainability (heatmaps + explanations).
    role = db.Column(db.String(20), nullable=False, default='general',
                     server_default='general')
    prediction_history = db.relationship(
        'PredictionHistory',
        backref='user',
        lazy='dynamic',
        cascade='all, delete-orphan'
    )

    def get_id(self):
        """What the login cookie stores: the id plus the account's creation
        time. If the database is reset (e.g. a Space restart) a new account
        can get the same id, but never the same creation time, so an old
        cookie cannot log anyone into someone else's new account."""
        stamp = int(self.created_at.timestamp() * 1_000_000) if self.created_at else 0
        return f"{self.id}:{stamp}"

    @property
    def is_researcher(self):
        """Researcher users also get explainability (XAI)."""
        return self.role in ('researcher', 'advanced')

    @property
    def is_advanced(self):
        """Backward-compatible alias for existing templates and integrations."""
        return self.is_researcher

    @property
    def role_label(self):
        return 'Researcher' if self.is_researcher else 'General User'

    def set_password(self, password):
        """Hash and set the user's password."""
        import bcrypt
        self.password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

    def check_password(self, password):
        """Verify the user's password."""
        import bcrypt
        try:
            return bcrypt.checkpw(password.encode('utf-8'), self.password_hash.encode('utf-8'))
        except Exception:
            return False

    def __repr__(self):
        return f'<User {self.email}>'


class PredictionHistory(db.Model):
    """Per-user saved prediction history for the dashboard history panel."""

    __tablename__ = 'prediction_history'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    class_name = db.Column(db.String(120), nullable=False)
    class_index = db.Column(db.Integer, nullable=False)
    confidence = db.Column(db.Float, nullable=False)
    image_base64 = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)

    def to_dict(self):
        return {
            'id': self.id,
            'class_name': self.class_name,
            'class_index': self.class_index,
            'confidence': round(float(self.confidence), 2),
            'image_base64': self.image_base64,
            'created_at': self.created_at.isoformat() + 'Z',
        }

    def __repr__(self):
        return f'<PredictionHistory user={self.user_id} class={self.class_name} conf={self.confidence:.2f}>'