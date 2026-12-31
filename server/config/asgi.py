import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
application = get_asgi_application()

# Django loads the routes with the first request. Load them now, so that this request is not slower.
import config.urls  # noqa: E402, F401
