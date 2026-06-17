import logging

from celery import shared_task

from paperless_drive.drive import DriveAccountHandler
from paperless_drive.models import DriveAccount

logger = logging.getLogger("paperless_drive")


@shared_task
def sync_drive_metadata(account_ids: list[int] | None = None) -> str:
    accounts = (
        DriveAccount.objects.filter(pk__in=account_ids)
        if account_ids
        else DriveAccount.objects.all()
    )
    synced = 0
    for account in accounts:
        try:
            DriveAccountHandler(account).sync_metadata()
            synced += 1
        except Exception:
            logger.exception(f"Error syncing metadata for account {account.email}")

    return f"Synced {synced} account(s)."
