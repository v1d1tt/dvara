import os
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlsplit

BASE_DIR = Path(__file__).resolve().parent.parent

# Vercel sets VERCEL=1 in the build and in the running server.
LIVE = os.environ.get("VERCEL") == "1"

# On the live site a missing secret stops the start. No fallback: a guessed key would be worse.
SECRET_KEY = os.environ["SECRET_KEY"] if LIVE else "only-for-this-computer"
CRON_SECRET = os.environ["CRON_SECRET"] if LIVE else os.environ.get("CRON_SECRET", "")
DEBUG = False
ALLOWED_HOSTS = [".vercel.app"] if LIVE else ["localhost", "127.0.0.1", "testserver"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# The commit that runs here.
VERSION = os.environ.get("VERCEL_GIT_COMMIT_SHA", "")[:7] or "dev"

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"
USE_TZ = True

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "ninja",
    "accounts",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]

# Cannot change after the first migration without pain.
AUTH_USER_MODEL = "accounts.Person"

# Django refuses a body above 2.5 MB. The host takes up to 4.5 MB.
DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024


def database(address: str) -> dict[str, object]:
    url = urlsplit(address)
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": unquote(url.path.lstrip("/")),
        "USER": unquote(url.username or ""),
        "PASSWORD": unquote(url.password or ""),
        "HOST": url.hostname or "",
        "PORT": url.port or "",
        "CONN_HEALTH_CHECKS": True,
        # Neon's pooler gives a connection to somebody else after each transaction.
        "DISABLE_SERVER_SIDE_CURSORS": True,
        "OPTIONS": {
            **dict(parse_qsl(url.query)),
            "application_name": "dvara-django",
            "pool": {"min_size": 0, "max_size": 5, "timeout": 10},
        },
    }


# Without an address only the parts work that need no database, for example the OpenAPI file.
DATABASE_URL = os.environ.get("DATABASE_URL", "")
DATABASES = {"default": database(DATABASE_URL)} if DATABASE_URL else {}
