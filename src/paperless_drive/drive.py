import logging
from datetime import datetime

import httpx
from django.utils import timezone

from paperless_drive.models import DriveAccount
from paperless_drive.models import DriveFile
from paperless_drive.oauth import PaperlessDriveOAuth2Manager

logger = logging.getLogger("paperless_drive")

DRIVE_API = "https://www.googleapis.com/drive/v3"

# Only folders are truly excluded — Google Docs/Sheets/Slides etc. are indexed
# and opened via their webViewLink; downloading them uses the export API separately.
EXCLUDED_MIME_TYPES = {"application/vnd.google-apps.folder"}

# These native types can't be downloaded directly (no binary blob); they open in Drive
NATIVE_MIME_TYPES = {
    "application/vnd.google-apps.document",
    "application/vnd.google-apps.spreadsheet",
    "application/vnd.google-apps.presentation",
    "application/vnd.google-apps.form",
    "application/vnd.google-apps.drawing",
    "application/vnd.google-apps.map",
    "application/vnd.google-apps.site",
    "application/vnd.google-apps.script",
    "application/vnd.google-apps.shortcut",
}


class DriveAccountHandler:
    def __init__(self, account: DriveAccount):
        self.account = account

    def _get_valid_token(self) -> str:
        if self.account.expiration and self.account.expiration > timezone.now():
            return self.account.access_token
        manager = PaperlessDriveOAuth2Manager()
        refreshed = manager.refresh_account_oauth_token(self.account)
        if not refreshed:
            raise RuntimeError(f"Failed to refresh token for account {self.account.email}")
        self.account.refresh_from_db()
        return self.account.access_token

    def _get_folder_names(self, client: httpx.Client, headers: dict, folder_ids: set[str]) -> dict[str, str]:
        """Return a mapping of folder_id -> folder_name for the given IDs."""
        result: dict[str, str] = {}
        ids_to_fetch = list(folder_ids - {""})
        # Batch by querying each folder id; Drive API doesn't support batch GET easily
        for fid in ids_to_fetch:
            try:
                resp = client.get(
                    f"{DRIVE_API}/files/{fid}",
                    headers=headers,
                    params={"fields": "id,name", "supportsAllDrives": "true"},
                )
                if resp.status_code == 200:
                    result[fid] = resp.json().get("name", fid)
            except Exception:
                result[fid] = fid
        return result

    def sync_metadata(self):
        token = self._get_valid_token()
        headers = {"Authorization": f"Bearer {token}"}
        file_ids_seen: set[str] = set()
        all_files: list[dict] = []

        with httpx.Client(timeout=30) as client:
            page_token = None
            while True:
                params = {
                    "pageSize": 1000,
                    "fields": "nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,parents)",
                    "q": "trashed=false and mimeType != 'application/vnd.google-apps.folder'",
                    "includeItemsFromAllDrives": "true",
                    "supportsAllDrives": "true",
                    "corpora": "allDrives",
                }
                if page_token:
                    params["pageToken"] = page_token

                resp = client.get(f"{DRIVE_API}/files", headers=headers, params=params)
                resp.raise_for_status()
                data = resp.json()

                for f in data.get("files", []):
                    if f["mimeType"] not in EXCLUDED_MIME_TYPES:
                        all_files.append(f)

                page_token = data.get("nextPageToken")
                if not page_token:
                    break

            # Resolve unique parent folder names in one pass
            parent_ids = {f["parents"][0] for f in all_files if f.get("parents")}
            folder_names = self._get_folder_names(client, headers, parent_ids)

            for f in all_files:
                file_ids_seen.add(f["id"])
                modified = None
                if f.get("modifiedTime"):
                    modified = datetime.fromisoformat(
                        f["modifiedTime"].replace("Z", "+00:00"),
                    )
                parent_id = f["parents"][0] if f.get("parents") else ""
                DriveFile.objects.update_or_create(
                    account=self.account,
                    file_id=f["id"],
                    defaults={
                        "name": f["name"],
                        "mime_type": f.get("mimeType", ""),
                        "size": f.get("size"),
                        "modified_time": modified,
                        "web_view_link": f.get("webViewLink", ""),
                        "folder_id": parent_id,
                        "folder_name": folder_names.get(parent_id, ""),
                        "is_native": f.get("mimeType", "") in NATIVE_MIME_TYPES,
                    },
                )

        removed, _ = self.account.files.exclude(file_id__in=file_ids_seen).delete()
        logger.info(
            f"Synced {len(file_ids_seen)} files for account {self.account.email}; "
            f"removed {removed} stale records",
        )

    def download_file(self, file_id: str) -> tuple[bytes, str, str]:
        """Return (content_bytes, filename, mime_type)."""
        token = self._get_valid_token()
        headers = {"Authorization": f"Bearer {token}"}

        with httpx.Client(timeout=120) as client:
            meta = client.get(
                f"{DRIVE_API}/files/{file_id}",
                headers=headers,
                params={"fields": "name,mimeType"},
            )
            meta.raise_for_status()
            name = meta.json().get("name", file_id)
            mime_type = meta.json().get("mimeType", "application/octet-stream")

            content_resp = client.get(
                f"{DRIVE_API}/files/{file_id}",
                headers=headers,
                params={"alt": "media"},
            )
            content_resp.raise_for_status()

        return content_resp.content, name, mime_type
