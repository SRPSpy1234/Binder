from django.db import models
from django.utils.translation import gettext_lazy as _

import documents.models as document_models


class DriveAccount(document_models.ModelWithOwner):
    class Meta:
        verbose_name = _("drive account")
        verbose_name_plural = _("drive accounts")

    name = models.CharField(_("name"), max_length=256, unique=True)

    email = models.CharField(_("email"), max_length=256, blank=True, default="")

    access_token = models.TextField(_("access token"))

    refresh_token = models.TextField(_("refresh token"))

    expiration = models.DateTimeField(
        _("expiration"),
        blank=True,
        null=True,
        help_text=_("The expiration date of the access token."),
    )

    def __str__(self):
        return self.name


class DriveFile(models.Model):
    class Meta:
        verbose_name = _("drive file")
        verbose_name_plural = _("drive files")
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["account", "file_id"],
                name="paperless_drive_drivefile_unique_account_file",
            ),
        ]

    account = models.ForeignKey(
        DriveAccount,
        related_name="files",
        on_delete=models.CASCADE,
        verbose_name=_("account"),
    )

    file_id = models.CharField(_("Drive file ID"), max_length=255)

    name = models.CharField(_("name"), max_length=1024)

    mime_type = models.CharField(_("MIME type"), max_length=255, blank=True, default="")

    size = models.BigIntegerField(_("size (bytes)"), null=True, blank=True)

    modified_time = models.DateTimeField(_("modified time"), null=True, blank=True)

    web_view_link = models.URLField(_("web view link"), max_length=1024, blank=True, default="")

    folder_id = models.CharField(_("parent folder ID"), max_length=255, blank=True, default="")

    folder_name = models.CharField(_("parent folder name"), max_length=1024, blank=True, default="")

    is_native = models.BooleanField(
        _("native Google format"),
        default=False,
        help_text=_("True for Google Docs/Sheets/Slides — open in Drive, cannot download directly."),
    )

    def __str__(self):
        return self.name
