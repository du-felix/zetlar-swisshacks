"""
Django settings for the SwissHacks XRPL fintech backend.

Configuration is driven by environment variables (see backend/.env.example).
The database defaults to SQLite for zero-config local dev and switches to
Postgres automatically when POSTGRES_HOST is set.
"""
from pathlib import Path

import dj_database_url
from dotenv import load_dotenv
import os

BASE_DIR = Path(__file__).resolve().parent.parent

# Load backend/.env if present (does not override real environment variables).
load_dotenv(BASE_DIR / ".env")


def env_bool(key: str, default: bool = False) -> bool:
    return os.getenv(key, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def env_list(key: str, default: str = "") -> list[str]:
    raw = os.getenv(key, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


# --- Core ---------------------------------------------------------------------
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "dev-insecure-change-me")
# Defaults True so the demo runs with no .env. Production MUST set
# DJANGO_DEBUG=False — and when it does, the boot guard below refuses to start
# while the insecure dev secrets are still in place.
DEBUG = env_bool("DJANGO_DEBUG", True)
# Defaults trust local dev + our PaaS hosts (Django's leading-dot = subdomain
# wildcard), so the API answers on Railway/Vercel/zetlar WITHOUT any env var.
# `.railway.app` already matches `swisshacks-production.up.railway.app`.
ALLOWED_HOSTS = env_list(
    "DJANGO_ALLOWED_HOSTS",
    "localhost,127.0.0.1,0.0.0.0,.railway.app,.zetlar.com,.vercel.app",
)

# Railway injects the service's public domain at runtime — trust it automatically.
RAILWAY_DOMAIN = os.getenv("RAILWAY_PUBLIC_DOMAIN")
if RAILWAY_DOMAIN:
    ALLOWED_HOSTS.append(RAILWAY_DOMAIN)

# Nuclear escape hatch for fast iteration (Host-header checks off). Hackathon-safe.
if env_bool("DJANGO_ALLOW_ALL_HOSTS", False):
    ALLOWED_HOSTS = ["*"]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party
    "rest_framework",
    "corsheaders",
    # Local apps
    "apps.core",
    "apps.xrpl_gateway",
    "apps.invoices",
    "apps.risk",
    "apps.agent",
    "apps.verification",
    "apps.integrations",
    "apps.fund",
]

# --- Verification gate (apps.verification) -------------------------------------
# External integrations are STUBBED by default so dev/CI never reach the network.
# Flip these on once real endpoints/credentials are configured (see app README).
VERIFICATION_USE_LIVE_SAT = env_bool("VERIFICATION_USE_LIVE_SAT", False)
# RUG + Complemento de Pago have no stable public API → endpoints are config-only:
RUG_SEARCH_ENDPOINT = os.environ.get("RUG_SEARCH_ENDPOINT", "")        # CONFIG, never hardcode
RUG_SEARCH_API_KEY = os.environ.get("RUG_SEARCH_API_KEY", "")          # CONFIG
COMPLEMENTO_FEED_ENDPOINT = os.environ.get("COMPLEMENTO_FEED_ENDPOINT", "")  # CONFIG (PAC/aggregator)
# Belvo (Open Finance + SAT/CFDI aggregator) — blank → connector stays in stub mode.
BELVO_SECRET_ID = os.environ.get("BELVO_SECRET_ID", "")
BELVO_SECRET_PASSWORD = os.environ.get("BELVO_SECRET_PASSWORD", "")
BELVO_ENV = os.environ.get("BELVO_ENV", "sandbox")
BELVO_LINK_ID = os.environ.get("BELVO_LINK_ID", "")  # exporter's consented link (demo: single)
# Xaman (XUMM) wallet sign-in — blank → stub mode (demo resolves to a seeded address).
# Address-proof only (TransactionType: SignIn); we never ask Xaman to sign value txns.
XAMAN_API_KEY = os.environ.get("XAMAN_API_KEY", "")
XAMAN_API_SECRET = os.environ.get("XAMAN_API_SECRET", "")

# Shared secret protecting money-movement / KYC / connector write endpoints.
# Unset (dev/demo) → those endpoints stay open so the keyless frontend works; set
# in prod (and as VITE_API_KEY on the frontend) → anonymous callers are blocked.
# See apps.core.permissions.PlatformKeyWhenConfigured.
PLATFORM_API_KEY = os.environ.get("PLATFORM_API_KEY", "")

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# --- Database -----------------------------------------------------------------
# Priority: DATABASE_URL (Supabase/Railway) > discrete POSTGRES_* > SQLite (dev).
if os.getenv("DATABASE_URL"):
    DATABASES = {
        "default": dj_database_url.parse(
            os.environ["DATABASE_URL"], conn_max_age=600, ssl_require=True
        )
    }
    # Keeps things happy behind Supabase / pgBouncer connection pooling.
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True
elif os.getenv("POSTGRES_HOST"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "swisshacks"),
            "USER": os.getenv("POSTGRES_USER", "swisshacks"),
            "PASSWORD": os.getenv("POSTGRES_PASSWORD", "swisshacks"),
            "HOST": os.getenv("POSTGRES_HOST", "localhost"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# --- Auth / i18n / static -----------------------------------------------------
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

# --- Uploaded document storage (Supabase Storage — S3-compatible) -------------
# KYC documents upload here. The bucket is PUBLIC: uploads use the S3 keys, but
# reads are plain public URLs (no signed-token expiry) — simplest path for the
# demo. With no keys set (local dev) files fall back to disk under MEDIA_ROOT.
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

AWS_S3_ENDPOINT_URL = os.getenv(
    "AWS_S3_ENDPOINT_URL",
    "https://oclvfwqhzvwsxvjybmni.storage.supabase.co/storage/v1/s3",
)
AWS_S3_REGION_NAME = os.getenv("AWS_S3_REGION_NAME", "eu-west-1")
AWS_STORAGE_BUCKET_NAME = os.getenv("AWS_STORAGE_BUCKET_NAME", "zetlar")
AWS_ACCESS_KEY_ID = os.getenv("AWS_ACCESS_KEY_ID", "")
AWS_SECRET_ACCESS_KEY = os.getenv("AWS_SECRET_ACCESS_KEY", "")
# Public read path: https://<project>.supabase.co/storage/v1/object/public/<bucket>/<key>
AWS_S3_CUSTOM_DOMAIN = os.getenv(
    "AWS_S3_CUSTOM_DOMAIN",
    f"oclvfwqhzvwsxvjybmni.supabase.co/storage/v1/object/public/{AWS_STORAGE_BUCKET_NAME}",
)

if AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY:
    STORAGES["default"] = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            "bucket_name": AWS_STORAGE_BUCKET_NAME,
            "endpoint_url": AWS_S3_ENDPOINT_URL,
            "region_name": AWS_S3_REGION_NAME,
            "addressing_style": "path",       # Supabase requires path-style addressing
            "signature_version": "s3v4",
            "file_overwrite": False,
            "default_acl": None,
            "querystring_auth": False,        # public bucket → plain public URLs, no token
            "custom_domain": AWS_S3_CUSTOM_DOMAIN,  # serve via Supabase public object path
        },
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Django REST Framework ----------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.AllowAny",  # Hackathon default — tighten before prod.
    ],
}

# --- CORS / CSRF / proxy ------------------------------------------------------
# Defaults already cover local dev + our own zetlar domains, so the deployed app
# works WITHOUT setting any env var. Override CORS_ALLOWED_ORIGINS to change them.
CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,"
    "https://app.zetlar.com,https://zetlar.com,https://www.zetlar.com",
)
# Regex so every Vercel preview + prod URL is allowed without listing each one.
# Defaults to *.vercel.app; override with CORS_ALLOWED_ORIGIN_REGEX.
CORS_ALLOWED_ORIGIN_REGEXES = [
    os.getenv("CORS_ALLOWED_ORIGIN_REGEX", r"^https://.*\.vercel\.app$")
]
# Escape hatch for fast iteration: CORS_ALLOW_ALL_ORIGINS=True allows any origin.
# Safe here — the API uses no cookies/credentials (see frontend/src/lib/api.ts).
CORS_ALLOW_ALL_ORIGINS = env_bool("CORS_ALLOW_ALL_ORIGINS", False)

# Where the React signing portal lives. The /confirm/<token> route is served by
# the FRONTEND, not this API, so counterparty confirmation links must point at the
# frontend origin — never the API host. In prod set FRONTEND_BASE_URL explicitly
# (e.g. the Vercel/app domain); in dev it falls back to the first CORS origin.
FRONTEND_BASE_URL = (
    os.getenv("FRONTEND_BASE_URL")
    or (CORS_ALLOWED_ORIGINS[0] if CORS_ALLOWED_ORIGINS else "http://localhost:5173")
).rstrip("/")

# Trusted origins for unsafe methods over HTTPS (Django admin / any future cookies).
CSRF_TRUSTED_ORIGINS = env_list(
    "CSRF_TRUSTED_ORIGINS",
    "https://app.zetlar.com,https://zetlar.com,https://www.zetlar.com",
)
if RAILWAY_DOMAIN:
    CSRF_TRUSTED_ORIGINS.append(f"https://{RAILWAY_DOMAIN}")

# Railway/Vercel terminate TLS at their edge proxy.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# --- E-mail -------------------------------------------------------------------
# Confirmation signing links are e-mailed to the buyer and the buyer's bank.
# For the demo we "send" to the console (printed in the runserver log) — set
# EMAIL_BACKEND + the SMTP_* vars to deliver for real. See apps/invoices/notifications.py.
EMAIL_BACKEND = os.getenv("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "Float Confirmations <no-reply@float.example>")

# --- XRPL ---------------------------------------------------------------------
# Default to DEVNET. The XLS-65 (Single-Asset Vault) and XLS-66 (Lending
# Protocol) amendments this product is built on are live on Devnet — not yet on
# Testnet/Mainnet. RLUSD is therefore simulated by a self-issued "USD" token.
# Never point at Mainnet with real funds. See docs/02 and docs/07.
XRPL_NETWORK = os.getenv("XRPL_NETWORK", "devnet")
XRPL_JSON_RPC_URL = os.getenv("XRPL_JSON_RPC_URL", "https://s.devnet.rippletest.net:51234")
XRPL_WS_URL = os.getenv("XRPL_WS_URL", "wss://s.devnet.rippletest.net:51233")

# Two self-issued demo tokens: USD (stand-in for RLUSD) and MXN (Mexican peso).
# Both are 3-char codes → no 40-char hex encoding needed. FX between them is a
# REAL on-chain AMM (see apps/xrpl_gateway/services.py). On Mainnet, USD maps to
# RLUSD and MXN to a regulated MXN stablecoin.
XRPL_STABLECOIN_CURRENCY = os.getenv("XRPL_STABLECOIN_CURRENCY", "USD")
XRPL_LOCAL_CURRENCY = os.getenv("XRPL_LOCAL_CURRENCY", "MXN")
# Indicative USD→MXN rate used ONLY to seed the AMM pool (~market mid-2026).
# The live rate the app shows is read back from the pool reserves on-chain.
XRPL_FX_PEG = os.getenv("XRPL_FX_PEG", "18")

XRPL_EXPLORER_TX_BASE = os.getenv("XRPL_EXPLORER_TX_BASE", "https://devnet.xrpl.org/transactions/")
XRPL_EXPLORER_ACCOUNT_BASE = os.getenv("XRPL_EXPLORER_ACCOUNT_BASE", "https://devnet.xrpl.org/accounts/")

# Symmetric key that encrypts the business records we anchor on-chain — an
# exporter's credit history, the invoice, the financing contract. The ledger
# entry is public and permanent (anyone can prove it exists and verify its
# integrity hash); only holders of this key can decrypt the contents. The Devnet
# default is fine for the demo — set a real secret in the environment for
# anything shared, and hold it in a KMS/HSM on Mainnet. See apps/xrpl_gateway/crypto.py.
PLATFORM_DATA_KEY = os.getenv("PLATFORM_DATA_KEY", "float-devnet-platform-key-change-me")

# --- Production boot guard -----------------------------------------------------
# Refuse to start in production (DEBUG off) while still carrying the insecure dev
# defaults for the two secrets that protect on-chain/business data. Demo runs with
# DEBUG defaulting True, so this never fires locally — it only triggers once a
# deploy sets DJANGO_DEBUG=False but forgets to set real secrets.
if not DEBUG:
    from django.core.exceptions import ImproperlyConfigured

    if SECRET_KEY == "dev-insecure-change-me":
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY is still the insecure dev default while DEBUG is off. "
            "Set a real DJANGO_SECRET_KEY for production "
            "(python -c \"import secrets; print(secrets.token_urlsafe(50))\")."
        )
    if PLATFORM_DATA_KEY == "float-devnet-platform-key-change-me":
        raise ImproperlyConfigured(
            "PLATFORM_DATA_KEY is still the insecure dev default while DEBUG is off. "
            "Set a real PLATFORM_DATA_KEY for production (hold it in a KMS/HSM on Mainnet)."
        )
