"""
LibreOffice document parser for Paperless.

Converts Office documents (DOCX, DOC, XLS, XLSX, PPTX, PPT, ODT, etc.)
to PDF using LibreOffice headless, then hands off to the PDF/OCR parser.
"""
from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING
from typing import Self
from types import TracebackType

from django.conf import settings

from documents.parsers import ParseError
from paperless.version import __full_version_str__

if TYPE_CHECKING:
    import datetime
    from paperless.parsers import ParserContext

logger = logging.getLogger("paperless.parsing.libreoffice")

_SOFFICE_PATHS = [
    # macOS Homebrew (Apple Silicon)
    "/opt/homebrew/bin/soffice",
    # macOS Homebrew (Intel)
    "/usr/local/bin/soffice",
    # macOS app bundle
    "/Applications/LibreOffice.app/Contents/MacOS/soffice",
    # Linux system install
    "/usr/bin/soffice",
    "/usr/local/bin/soffice",
    # Windows default installs
    r"C:\Program Files\LibreOffice\program\soffice.exe",
    r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
]

_SUPPORTED_MIME_TYPES: dict[str, str] = {
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.ms-powerpoint": ".ppt",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
    "application/vnd.openxmlformats-officedocument.presentationml.slideshow": ".ppsx",
    "application/vnd.oasis.opendocument.presentation": ".odp",
    "application/vnd.oasis.opendocument.spreadsheet": ".ods",
    "application/vnd.oasis.opendocument.text": ".odt",
    "text/rtf": ".rtf",
}


def _find_soffice() -> str | None:
    found = shutil.which("soffice")
    if found:
        return found
    for p in _SOFFICE_PATHS:
        if Path(p).exists():
            return p
    return None


class LibreOfficeDocumentParser:
    """Convert Office documents to PDF via LibreOffice, then OCR the PDF."""

    name: str = "Paperless-ngx LibreOffice Parser"
    version: str = __full_version_str__
    author: str = "Paperless-ngx Contributors"
    url: str = "https://github.com/paperless-ngx/paperless-ngx"

    @classmethod
    def supported_mime_types(cls) -> dict[str, str]:
        return _SUPPORTED_MIME_TYPES

    @classmethod
    def score(cls, mime_type: str, filename: str, path: Path | None = None) -> int | None:
        if mime_type in _SUPPORTED_MIME_TYPES and _find_soffice():
            return 20
        return None

    @property
    def can_produce_archive(self) -> bool:
        return True

    @property
    def requires_pdf_rendition(self) -> bool:
        return True

    def __init__(self, logging_group: object = None) -> None:
        settings.SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
        self._tempdir = Path(
            tempfile.mkdtemp(prefix="paperless-lo-", dir=settings.SCRATCH_DIR),
        )
        self._text: str = ""
        self._date = None
        self._archive_path: Path | None = None

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None:
        shutil.rmtree(self._tempdir, ignore_errors=True)

    def configure(self, context: ParserContext) -> None:
        pass

    def parse(self, document_path: Path, mime_type: str, *, produce_archive: bool = True) -> None:
        soffice = _find_soffice()
        if not soffice:
            raise ParseError("LibreOffice (soffice) not found on PATH")

        ext = _SUPPORTED_MIME_TYPES.get(mime_type, ".doc")
        src = self._tempdir / f"input{ext}"
        shutil.copy(document_path, src)

        logger.info("Converting %s to PDF via LibreOffice", document_path.name)
        result = subprocess.run(
            [soffice, "--headless", "--convert-to", "pdf", "--outdir", str(self._tempdir), str(src)],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode != 0:
            raise ParseError(f"LibreOffice conversion failed: {result.stderr or result.stdout}")

        pdfs = list(self._tempdir.glob("*.pdf"))
        if not pdfs:
            raise ParseError("LibreOffice did not produce a PDF output")
        pdf_path = pdfs[0]

        from paperless.parsers.tesseract import RasterisedDocumentParser
        with RasterisedDocumentParser(logging_group=self._tempdir) as pdf_parser:
            pdf_parser.parse(pdf_path, "application/pdf", produce_archive=produce_archive)
            self._text = pdf_parser.get_text()
            self._date = pdf_parser.get_date()
            archive = pdf_parser.get_archive_path()
            if archive and archive.exists():
                dest = self._tempdir / "archive.pdf"
                shutil.copy(archive, dest)
                self._archive_path = dest

    def get_text(self) -> str:
        return self._text

    def get_date(self):
        return self._date

    def get_archive_path(self) -> Path | None:
        return self._archive_path

    def get_thumbnail(self, document_path: Path, mime_type: str) -> Path:
        from paperless.parsers.tesseract import RasterisedDocumentParser
        # If we already have a converted PDF from parse(), use it; otherwise convert now.
        if self._archive_path and self._archive_path.exists():
            src = self._archive_path
        else:
            soffice = _find_soffice()
            if soffice:
                ext = _SUPPORTED_MIME_TYPES.get(mime_type, ".doc")
                tmp_src = self._tempdir / f"thumb_input{ext}"
                shutil.copy(document_path, tmp_src)
                subprocess.run(
                    [soffice, "--headless", "--convert-to", "pdf", "--outdir", str(self._tempdir), str(tmp_src)],
                    capture_output=True, timeout=120,
                )
                pdfs = list(self._tempdir.glob("thumb_input*.pdf"))
                src = pdfs[0] if pdfs else document_path
            else:
                src = document_path
        with RasterisedDocumentParser() as p:
            thumb = p.get_thumbnail(src, "application/pdf")
            dest = self._tempdir / thumb.name
            shutil.copy(thumb, dest)
            return dest

    def get_page_count(self, document_path: Path, mime_type: str) -> int | None:
        return None

    def get_metadata(self, document_path: Path, mime_type: str):
        return []
