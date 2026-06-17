from documents.serialisers import OwnedObjectSerializer
from paperless_drive.models import DriveAccount
from paperless_drive.models import DriveFile
from rest_framework import serializers


class DriveAccountSerializer(OwnedObjectSerializer):
    class Meta:
        model = DriveAccount
        fields = [
            "id",
            "name",
            "email",
            "owner",
            "user_can_change",
            "permissions",
            "set_permissions",
            "expiration",
        ]
        read_only_fields = ["email", "expiration"]


class DriveFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = DriveFile
        fields = [
            "id",
            "account",
            "file_id",
            "name",
            "mime_type",
            "size",
            "modified_time",
            "web_view_link",
            "folder_id",
            "folder_name",
            "is_native",
        ]
        read_only_fields = fields
