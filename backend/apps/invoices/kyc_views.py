"""KYC document upload/list/delete — stores blobs in object storage (Supabase
Storage in prod, local disk in dev) and metadata in Postgres. `subject` is the
exporter's XRPL wallet address (or a name key when no wallet exists)."""
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response

from apps.core.permissions import PlatformKeyWhenConfigured

from .models import KycDocument
from .serializers import KycDocumentSerializer

MAX_BYTES = 25 * 1024 * 1024  # 25 MB per document

# The fixed set of documents the KYC drawer collects. Anything else is rejected
# so doc_type can never carry a crafted storage path.
ALLOWED_DOC_TYPES = {"constancia", "acta", "rep_id", "address", "bank"}


def _bad_subject(subject: str) -> bool:
    """A subject is the exporter's wallet address or a free-text name key, so we
    don't over-restrict it — but it must never carry path-traversal tokens."""
    return (
        not subject
        or len(subject) > 128
        or ".." in subject
        or "/" in subject
        or "\\" in subject
        or any(ord(c) < 32 for c in subject)
    )


@api_view(["GET", "POST"])
@permission_classes([PlatformKeyWhenConfigured])
@parser_classes([MultiPartParser, FormParser])
def kyc_documents(request, subject: str):
    if _bad_subject(subject):
        return Response({"detail": "Invalid subject."}, status=status.HTTP_400_BAD_REQUEST)
    if request.method == "GET":
        qs = KycDocument.objects.filter(subject=subject)
        return Response(KycDocumentSerializer(qs, many=True).data)

    upload = request.FILES.get("file")
    if not upload:
        return Response({"detail": "No file in form field 'file'."}, status=status.HTTP_400_BAD_REQUEST)
    if upload.size and upload.size > MAX_BYTES:
        return Response({"detail": "File exceeds 25 MB."}, status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)

    doc_type = (request.data.get("doc_type") or "").strip()
    if doc_type not in ALLOWED_DOC_TYPES:
        return Response({"detail": "Invalid doc_type."}, status=status.HTTP_400_BAD_REQUEST)

    doc = KycDocument.objects.create(
        subject=subject,
        exporter_name=(request.data.get("exporter_name") or "")[:200],
        doc_type=doc_type,
        file=upload,
        original_name=(getattr(upload, "name", "") or "")[:255],
        content_type=(getattr(upload, "content_type", "") or "")[:120],
        size=getattr(upload, "size", 0) or 0,
    )
    return Response(KycDocumentSerializer(doc).data, status=status.HTTP_201_CREATED)


@api_view(["DELETE"])
@permission_classes([PlatformKeyWhenConfigured])
def kyc_document_detail(_request, subject: str, pk: int):
    try:
        doc = KycDocument.objects.get(pk=pk, subject=subject)
    except KycDocument.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)
    doc.file.delete(save=False)  # remove the blob from storage too
    doc.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)
