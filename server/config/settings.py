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
# The addresses of this deployment. The daily job calls the second one, previews use both.
LIVE_HOSTS = [
    "dvara.vercel.app" if os.environ.get("VERCEL_ENV") == "production" else "",
    os.environ.get("VERCEL_URL", ""),
    os.environ.get("VERCEL_BRANCH_URL", "") if os.environ.get("VERCEL_ENV") == "preview" else "",
]
ALLOWED_HOSTS = (
    [host for host in LIVE_HOSTS if host] if LIVE else ["localhost", "127.0.0.1", "testserver"]
)
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# The commit that runs here.
VERSION = os.environ.get("VERCEL_GIT_COMMIT_SHA", "")[:7] or "dev"

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"
USE_TZ = True

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.github",
    "allauth.socialaccount.providers.google",
    "allauth.headless",
    "ninja",
    "accounts",
    "teams",
    "interviews",
    "reports",
    "limits",
    "own_accounts",
    "hiring",
    "practice",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.middleware.NoStore",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "config.middleware.CsrfForEveryWrite",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "allauth.account.middleware.AccountMiddleware",
]

# Sessions. `__Host-` ties a cookie to exactly this address. It needs `Secure`, which Safari does
# not accept on http://localhost, so a computer uses the plain names.
SESSION_ENGINE = "accounts.sessions"
SESSION_COOKIE_NAME = "__Host-sessionid" if LIVE else "sessionid"
SESSION_COOKIE_SECURE = LIVE
SESSION_COOKIE_AGE = 14 * 24 * 60 * 60  # The privacy page names this number.
# Opens one interview for somebody without an account. The database has only its hash.
INTERVIEW_COOKIE_NAME = "__Host-interview" if LIVE else "interview"
CSRF_COOKIE_NAME = "__Host-csrftoken" if LIVE else "csrftoken"
CSRF_COOKIE_SECURE = LIVE
CSRF_FAILURE_VIEW = "config.middleware.csrf_failed"

# Sign-in with GitHub and Google (ADR 0009). config/urls.py opens the few routes that we use.
AUTHENTICATION_BACKENDS = ["allauth.account.auth_backends.AuthenticationBackend"]
HEADLESS_ONLY = True
HEADLESS_CLIENTS = ("browser",)
HEADLESS_FRONTEND_URLS = {"socialaccount_login_error": "/sign-in"}
SOCIALACCOUNT_ONLY = True
SOCIALACCOUNT_ADAPTER = "accounts.sign_in.SignInAdapter"
SOCIALACCOUNT_EMAIL_AUTHENTICATION = False  # Never join two accounts by their email.
SOCIALACCOUNT_STORE_TOKENS = False
ACCOUNT_ADAPTER = "accounts.sign_in.AccountAdapter"
ACCOUNT_EMAIL_VERIFICATION = "none"
ACCOUNT_LOGIN_METHODS = {"email"}
ACCOUNT_SIGNUP_FIELDS = ["email*"]
ACCOUNT_USER_MODEL_USERNAME_FIELD = None


def sign_in_way(provider: str, *scope: str) -> dict[str, object]:
    """The keys of one provider. Without them the server starts, and the page says 'not ready'."""
    client_id = os.environ.get(f"SIGNIN_{provider}_ID", "")
    secret = os.environ.get(f"SIGNIN_{provider}_SECRET", "")
    keys = {"client_id": client_id, "secret": secret, "key": ""}
    return {
        "APPS": [keys] if client_id and secret else [],
        "SCOPE": list(scope),
        "OAUTH_PKCE_ENABLED": True,
    }


SOCIALACCOUNT_PROVIDERS = {
    "github": sign_in_way("GITHUB", "user:email"),
    "google": sign_in_way("GOOGLE", "openid", "email", "profile"),
}

# Dvara sends no emails. If a package tries it, the mail goes nowhere and the page still works.
MAILERS = {"default": {"BACKEND": "django.core.mail.backends.dummy.EmailBackend"}}

# The AI services (ADR 0005). Without a key the server starts, and its model counts as failed.
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
CLOUDFLARE_ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
CLOUDFLARE_API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
# The browser tests put a made-up AI server here. On the host this is impossible: answers of people
# and our keys go only to the addresses in `ai/service.py`.
AI_ADDRESS = "" if LIVE else os.environ.get("AI_ADDRESS", "")
# The browser tests start more interviews in a minute than the pots of one day hold.
POTS_TIMES = 1 if LIVE else int(os.environ.get("POTS_TIMES", "1"))

# Cannot change after the first migration without pain.
AUTH_USER_MODEL = "accounts.Person"

# Django refuses a body above 2.5 MB. The host takes up to 4.5 MB.
DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
# Above this size Django writes a body to a file for a moment. Speech must never be in a file.
FILE_UPLOAD_MAX_MEMORY_SIZE = DATA_UPLOAD_MAX_MEMORY_SIZE

# One line of numbers for each turn, see `interviews/work.py`. Never a text and never a name.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"plain": {"class": "logging.StreamHandler"}},
    "loggers": {
        "ai": {"handlers": ["plain"], "level": "INFO"},
        "interviews": {"handlers": ["plain"], "level": "INFO"},
        "hiring": {"handlers": ["plain"], "level": "INFO"},
        "practice": {"handlers": ["plain"], "level": "INFO"},
    },
}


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
