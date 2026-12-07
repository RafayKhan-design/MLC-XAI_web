"""
Application configuration settings.
"""

import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(path=BASE_DIR / '.env'):
    """Read KEY=value lines from a local .env (not committed) into the
    environment. Real environment variables win."""
    if not path.is_file():
        return
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()

class Config:
    """Flask application configuration."""

    # Secret key that signs login sessions. Never hard-code it: anyone who can
    # read the (public) code could forge a login. Set SECRET_KEY as a Space
    # secret / in .env; without it a random key is made at start-up, which
    # only means everyone is logged out when the app restarts.
    SECRET_KEY = os.environ.get('SECRET_KEY') or secrets.token_hex(32)

    # Hugging Face Spaces (SPACE_ID is set automatically there) shows the app
    # inside an iframe on huggingface.co. Browsers only send cookies to a
    # cross-site iframe when they are SameSite=None + Secure, so without this
    # the login session would be dropped on every request.
    if os.environ.get('SPACE_ID'):
        SESSION_COOKIE_SAMESITE = 'None'
        SESSION_COOKIE_SECURE = True
        SESSION_COOKIE_PARTITIONED = True
        REMEMBER_COOKIE_SAMESITE = 'None'
        REMEMBER_COOKIE_SECURE = True

    # Database configuration
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL') or \
        f'sqlite:///{BASE_DIR / "instance" / "mlrsnet.db"}'
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Upload configuration
    UPLOAD_FOLDER = BASE_DIR / 'uploads'
    MAX_CONTENT_LENGTH = 50 * 1024 * 1024  # 50MB max upload
    ALLOWED_EXTENSIONS = {'jpg', 'jpeg', 'png'}  # Only JPG and PNG

    # Model configuration
    # Ships with the repo (Git LFS). MODEL_PATH can override the location.
    MODEL_PATH = Path(os.environ.get('MODEL_PATH') or
                      BASE_DIR / 'model_saved' / 'MLRSNet' / 'fold_1.pth')

    # Image preprocessing parameters (ImageNet normalization)
    IMAGENET_MEAN = [0.485, 0.456, 0.406]
    IMAGENET_STD = [0.229, 0.224, 0.225]
    IMAGE_SIZE = 224

    # 46 class names for MLRSNet
    CLASS_NAMES = [
        'airplane',
        'airport',
        'bareland',
        'baseball_diamond',
        'basketball_court',
        'beach',
        'bridge',
        'chaparral',
        'cloud',
        'commercial_area',
        'dense_residential_area',
        'desert',
        'eroded_farmland',
        'farmland',
        'forest',
        'freeway',
        'golf_course',
        'ground_track_field',
        'harbor_port',
        'industrial_area',
        'intersection',
        'island',
        'lake',
        'meadow',
        'mobile_home_park',
        'mountain',
        'overpass',
        'park',
        'parking_lot',
        'parkway',
        'railway',
        'railway_station',
        'river',
        'roundabout',
        'shipping_yard',
        'snowberg',
        'sparse_residential_area',
        'stadium',
        'storage_tank',
        'swimmimg_pool',
        'tennis_court',
        'terrace',
        'transmission_tower',
        'vegetable_greenhouse',
        'wetland',
        'wind_turbine'
    ]

    # Ensure upload folder exists
    @staticmethod
    def init_app(app):
        """Initialize app-specific configurations."""
        upload_folder = Path(app.config['UPLOAD_FOLDER'])
        upload_folder.mkdir(parents=True, exist_ok=True)
        instance_folder = BASE_DIR / 'instance'
        instance_folder.mkdir(parents=True, exist_ok=True)