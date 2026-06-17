import asyncio
import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from httpx_oauth.clients.google import GoogleOAuth2
from httpx_oauth.oauth2 import OAuth2Token
from httpx_oauth.oauth2 import RefreshTokenError

from paperless_drive.models import DriveAccount

# Read-only access is enough to list/download files; it avoids asking for
# permission to edit or delete anything in the user's Drive.
DRIVE_SCOPES = [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/userinfo.email",
]


class PaperlessDriveOAuth2Manager:
    def __init__(self, state: str | None = None):
        self._client = None
        self.state = state if state is not None else secrets.token_urlsafe(32)

    @property
    def client(self) -> GoogleOAuth2:
        if self._client is None:
            self._client = GoogleOAuth2(
                settings.GOOGLE_DRIVE_OAUTH_CLIENT_ID,
                settings.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET,
            )
        return self._client

    @property
    def oauth_callback_url(self) -> str:
        return f"{settings.OAUTH_CALLBACK_BASE_URL if settings.OAUTH_CALLBACK_BASE_URL is not None else settings.PAPERLESS_URL}{settings.BASE_URL}api/oauth/drive/callback/"

    @property
    def oauth_redirect_url(self) -> str:
        return f"{'http://localhost:4200/' if settings.DEBUG else settings.BASE_URL}drive"

    def get_authorization_url(self) -> str:
        return asyncio.run(
            self.client.get_authorization_url(
                redirect_uri=self.oauth_callback_url,
                scope=DRIVE_SCOPES,
                extras_params={"prompt": "consent", "access_type": "offline"},
                state=self.state,
            ),
        )

    def get_access_token(self, code: str) -> OAuth2Token:
        return asyncio.run(
            self.client.get_access_token(
                code=code,
                redirect_uri=self.oauth_callback_url,
            ),
        )

    def refresh_account_oauth_token(self, account: DriveAccount) -> bool:
        """
        Refreshes the oauth access token for the given drive account.
        """
        logger = logging.getLogger("paperless_drive")
        logger.debug(f"Attempting to refresh oauth token for account {account}")
        try:
            result: OAuth2Token = asyncio.run(
                self.client.refresh_token(refresh_token=account.refresh_token),
            )
            if "refresh_token" in result:
                account.refresh_token = result["refresh_token"]
            account.access_token = result["access_token"]
            account.expiration = timezone.now() + timedelta(
                seconds=result["expires_in"],
            )
            account.save()
            logger.debug(f"Successfully refreshed oauth token for account {account}")
            return True
        except RefreshTokenError as e:
            logger.error(f"Failed to refresh oauth token for account {account}: {e}")
            return False

    def validate_state(self, state: str) -> bool:
        return settings.DEBUG or (len(state) > 0 and state == self.state)
