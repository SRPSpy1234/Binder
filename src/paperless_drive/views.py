import logging
from datetime import timedelta
from typing import Any

import httpx
from django.http import HttpResponse
from django.http import HttpResponseBadRequest
from django.http import HttpResponseForbidden
from django.http import HttpResponseRedirect
from django.http import JsonResponse
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from drf_spectacular.utils import extend_schema_view
from drf_spectacular.utils import inline_serializer
from httpx_oauth.oauth2 import GetAccessTokenError
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter
from rest_framework.filters import SearchFilter
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet
from rest_framework.viewsets import ReadOnlyModelViewSet

from documents.filters import ObjectOwnedOrGrantedPermissionsFilter
from documents.views import PassUserMixin
from paperless.views import StandardPagination
from paperless_drive.drive import DriveAccountHandler
from paperless_drive.filters import DriveFileFilterSet
from paperless_drive.models import DriveAccount
from paperless_drive.models import DriveFile
from paperless_drive.oauth import PaperlessDriveOAuth2Manager
from paperless_drive.serialisers import DriveAccountSerializer
from paperless_drive.serialisers import DriveFileSerializer
from paperless_drive.tasks import sync_drive_metadata

logger = logging.getLogger("paperless_drive")


@extend_schema_view(
    sync=extend_schema(
        operation_id="drive_account_sync",
        description="Trigger a metadata sync for this Drive account.",
        responses={200: inline_serializer(
            name="DriveAccountSyncResponse",
            fields={"result": serializers.CharField(default="OK")},
        )},
    ),
)
class DriveAccountViewSet(PassUserMixin, ModelViewSet[DriveAccount]):
    model = DriveAccount
    queryset = DriveAccount.objects.all().order_by("pk")
    serializer_class = DriveAccountSerializer
    pagination_class = StandardPagination
    permission_classes = (IsAuthenticated,)
    filter_backends = (ObjectOwnedOrGrantedPermissionsFilter,)

    @action(methods=["post"], detail=True)
    def sync(self, request, pk=None):
        account = self.get_object()
        sync_drive_metadata.delay(account_ids=[account.pk])
        return Response({"result": "OK"})


class DriveFileViewSet(ReadOnlyModelViewSet[DriveFile]):
    queryset = DriveFile.objects.all().select_related("account")
    serializer_class = DriveFileSerializer
    pagination_class = StandardPagination
    permission_classes = (IsAuthenticated,)
    filter_backends = (DjangoFilterBackend, SearchFilter, OrderingFilter)
    filterset_class = DriveFileFilterSet
    search_fields = ["name"]
    ordering_fields = ["name", "size", "modified_time"]

    @action(methods=["get"], detail=True)
    def download(self, request, pk=None):
        drive_file = self.get_object()
        try:
            content, filename, mime_type = DriveAccountHandler(
                drive_file.account,
            ).download_file(drive_file.file_id)
        except Exception as e:
            logger.exception(f"Error downloading Drive file {drive_file.file_id}")
            return HttpResponseBadRequest(f"Download failed: {e}")

        response = HttpResponse(content, content_type=mime_type)
        safe_name = filename.encode("ascii", "replace").decode()
        response["Content-Disposition"] = f'attachment; filename="{safe_name}"'
        return response


class DriveOauthUrlView(GenericAPIView[Any]):
    permission_classes = (IsAuthenticated,)
    serializer_class = serializers.Serializer

    def get(self, request, format=None):
        if not request.user.has_perms(["paperless_drive.add_driveaccount"]):
            return HttpResponseForbidden(
                "You do not have permission to add drive accounts",
            )

        oauth_manager = PaperlessDriveOAuth2Manager()
        request.session["drive_oauth_state"] = oauth_manager.state
        return JsonResponse({"authorization_url": oauth_manager.get_authorization_url()})


@extend_schema_view(
    get=extend_schema(
        description="Callback view for Google Drive OAuth2 authentication",
        responses={200: None},
    ),
)
class DriveOauthCallbackView(GenericAPIView[Any]):
    permission_classes = (IsAuthenticated,)

    def get(self, request, format=None):
        if not request.user.has_perms(["paperless_drive.add_driveaccount"]):
            return HttpResponseBadRequest(
                "You do not have permission to add drive accounts",
            )

        code = request.query_params.get("code")
        if code is None:
            logger.error("Invalid drive oauth callback request: missing code")
            return HttpResponseBadRequest("Invalid request, see logs for more detail")

        oauth_manager = PaperlessDriveOAuth2Manager(
            state=request.session.get("drive_oauth_state"),
        )

        state = request.query_params.get("state", "")
        if not oauth_manager.validate_state(state):
            logger.error("Invalid drive oauth callback request: state validation failed")
            return HttpResponseBadRequest("Invalid request, see logs for more detail")

        try:
            result = oauth_manager.get_access_token(code)
            access_token = result["access_token"]
            refresh_token = result["refresh_token"]
            expires_in = result["expires_in"]

            email = ""
            userinfo = httpx.get(
                "https://www.googleapis.com/oauth2/v2/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=10,
            )
            if userinfo.status_code == 200:
                email = userinfo.json().get("email", "")

            account, _created = DriveAccount.objects.update_or_create(
                email=email,
                owner=request.user,
                defaults={
                    "name": email or f"Google Drive {timezone.now()}",
                    "access_token": access_token,
                    "refresh_token": refresh_token,
                    "expiration": timezone.now() + timedelta(seconds=expires_in),
                },
            )
            return HttpResponseRedirect(
                f"{oauth_manager.oauth_redirect_url}?drive_oauth_success=1&account_id={account.pk}",
            )
        except GetAccessTokenError:
            logger.error("Error getting access token from Google Drive OAuth")
            return HttpResponseRedirect(
                f"{oauth_manager.oauth_redirect_url}?drive_oauth_success=0",
            )
