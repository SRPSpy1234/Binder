from django.apps import AppConfig
from django.utils.translation import gettext_lazy as _


class PaperlessDriveConfig(AppConfig):
    name = "paperless_drive"

    verbose_name = _("Paperless Google Drive")
