import os

from django.core.asgi import get_asgi_application

from config.after import waits_for_work

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
application = waits_for_work(get_asgi_application())

# Django loads the routes with the first request. Load them now, so that this request is not slower.
import config.urls  # noqa: E402, F401
