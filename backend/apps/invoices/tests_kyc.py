"""KYC document upload security: storage-path traversal and input validation."""
import tempfile
from types import SimpleNamespace

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.invoices.models import KycDocument, kyc_document_path

# Upload tests write a blob — keep it in a throwaway dir on local disk storage,
# never the configured bucket or the repo's media/ folder.
_TMP_MEDIA = tempfile.mkdtemp(prefix="kyc-test-")
_DISK_STORAGE = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


class KycDocumentPathTest(TestCase):
    """kyc_document_path must never let crafted input escape the kyc/ prefix."""

    def _assert_safe(self, key: str):
        self.assertTrue(key.startswith("kyc/"), key)
        # No segment may be a traversal token, and no separators beyond the
        # three we intentionally join on.
        segments = key.split("/")
        self.assertNotIn("..", segments, key)
        self.assertNotIn("", segments, key)  # no empty segment (e.g. leading/double /)
        self.assertNotIn("\\", key, key)

    def test_clean_input_is_unchanged(self):
        inst = SimpleNamespace(subject="rExporter1", doc_type="constancia")
        self.assertEqual(
            kyc_document_path(inst, "scan.pdf"),
            "kyc/rExporter1/constancia/scan.pdf",
        )

    def test_subject_traversal_is_neutralized(self):
        inst = SimpleNamespace(subject="..", doc_type="constancia")
        self._assert_safe(kyc_document_path(inst, "scan.pdf"))

    def test_doc_type_traversal_is_neutralized(self):
        inst = SimpleNamespace(subject="rExporter1", doc_type="../../etc")
        self._assert_safe(kyc_document_path(inst, "scan.pdf"))

    def test_filename_traversal_is_neutralized(self):
        inst = SimpleNamespace(subject="rExporter1", doc_type="constancia")
        self._assert_safe(kyc_document_path(inst, "../../../etc/passwd"))

    def test_control_chars_and_backslashes_removed(self):
        inst = SimpleNamespace(subject="r\\..\x00x", doc_type="a\\b")
        self._assert_safe(kyc_document_path(inst, "a\\b\x00.pdf"))


@override_settings(MEDIA_ROOT=_TMP_MEDIA, STORAGES=_DISK_STORAGE)
class KycDocumentViewValidationTest(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_upload_rejects_doc_type_outside_allowlist(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        f = SimpleUploadedFile("scan.pdf", b"%PDF-1.4 data", content_type="application/pdf")
        resp = self.client.post(
            "/api/kyc/rExporter1/documents/",
            {"file": f, "doc_type": "../../evil"},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        self.assertFalse(KycDocument.objects.exists())

    def test_upload_rejects_subject_with_traversal(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        f = SimpleUploadedFile("scan.pdf", b"%PDF-1.4 data", content_type="application/pdf")
        resp = self.client.post(
            "/api/kyc/..%2F..%2Fevil/documents/",
            {"file": f, "doc_type": "constancia"},
            format="multipart",
        )
        # Either route does not match (404) or the view rejects it (400) — never 201.
        self.assertIn(resp.status_code, (400, 404), resp.content)
        self.assertFalse(KycDocument.objects.exists())

    def test_upload_accepts_valid_doc_type(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        f = SimpleUploadedFile("scan.pdf", b"%PDF-1.4 data", content_type="application/pdf")
        resp = self.client.post(
            "/api/kyc/rExporter1/documents/",
            {"file": f, "doc_type": "constancia"},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
