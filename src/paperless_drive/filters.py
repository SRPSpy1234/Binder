import django_filters

from paperless_drive.models import DriveFile


class DriveFileFilterSet(django_filters.FilterSet):
    name = django_filters.CharFilter(lookup_expr="icontains")
    account = django_filters.NumberFilter()
    folder_id = django_filters.CharFilter(lookup_expr="exact")
    folder_name = django_filters.CharFilter(lookup_expr="icontains")

    class Meta:
        model = DriveFile
        fields = ["name", "account", "folder_id", "folder_name"]
