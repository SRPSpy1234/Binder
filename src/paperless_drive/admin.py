from django.contrib import admin
from django.utils.translation import gettext_lazy as _
from guardian.admin import GuardedModelAdmin

from paperless_drive.models import DriveAccount
from paperless_drive.models import DriveFile


class DriveAccountAdmin(GuardedModelAdmin):
    list_display = ("name", "email")
    readonly_fields = ("access_token", "refresh_token", "expiration", "email")
    fieldsets = [
        (None, {"fields": ["name", "email"]}),
        (_("OAuth"), {"fields": ["access_token", "refresh_token", "expiration"]}),
    ]


class DriveFileAdmin(admin.ModelAdmin):
    list_display = ("name", "account", "mime_type", "size", "modified_time")
    list_filter = ("account",)
    search_fields = ("name",)
    ordering = ["name"]
    readonly_fields = ("account", "file_id", "name", "mime_type", "size", "modified_time", "web_view_link")


admin.site.register(DriveAccount, DriveAccountAdmin)
admin.site.register(DriveFile, DriveFileAdmin)
