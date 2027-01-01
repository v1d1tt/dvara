from allauth.headless.constants import Client
from allauth.headless.socialaccount.views import RedirectToProviderView
from allauth.socialaccount.providers.github.views import oauth2_callback as github_callback
from allauth.socialaccount.providers.google.views import oauth2_callback as google_callback
from django.urls import path

from config.api import api

# The package has many more routes. We name the three that we use, one by one, so that a new
# version of it cannot open another one. The package finds the callbacks by their names.
urlpatterns = [
    path("api/", api.urls),
    path(
        "_allauth/browser/v1/auth/provider/redirect",
        RedirectToProviderView.as_api_view(client=Client.BROWSER),
    ),
    path("accounts/github/login/callback/", github_callback, name="github_callback"),
    path("accounts/google/login/callback/", google_callback, name="google_callback"),
]
