"""
Internal financed-invoice registry adapters.

``DjangoRegistryAdapter`` is the real one: it reads/writes the
:class:`~apps.verification.models.FinancedInvoice` table and relies on its partial
unique constraint to make double-financing structurally impossible — a second
active ``register()`` for the same UUID raises :class:`DoubleFinanceError`
(translated from the DB ``IntegrityError``), even under concurrency.

``InMemoryRegistryAdapter`` is a dependency-free fake with identical semantics,
used by the unit tests so they exercise the gate logic without a database.
"""
from __future__ import annotations

from typing import Optional

from django.db import IntegrityError, transaction

from ..models import FinancedInvoice
from .base import DoubleFinanceError, RegistryAdapter, RegistryRecord

_ACTIVE = ("pending", "financed")


def _to_record(row: FinancedInvoice) -> RegistryRecord:
    return RegistryRecord(
        invoice_uuid=row.invoice_uuid,
        issuer_rfc=row.issuer_rfc,
        recipient_rfc=row.recipient_rfc,
        amount=row.amount,
        status=row.status,
        lender=row.lender,
        rug_aviso_ref=row.rug_aviso_ref or None,
    )


class DjangoRegistryAdapter(RegistryAdapter):
    def find_active(self, invoice_uuid: str) -> Optional[RegistryRecord]:
        row = (
            FinancedInvoice.objects.filter(invoice_uuid=invoice_uuid, status__in=_ACTIVE)
            .order_by("-created_at")
            .first()
        )
        return _to_record(row) if row else None

    def register(self, record: RegistryRecord) -> RegistryRecord:
        try:
            with transaction.atomic():  # don't poison the outer transaction on conflict
                row = FinancedInvoice.objects.create(
                    invoice_uuid=record.invoice_uuid,
                    issuer_rfc=record.issuer_rfc,
                    recipient_rfc=record.recipient_rfc,
                    amount=record.amount,
                    status=record.status or FinancedInvoice.Status.PENDING,
                    lender=record.lender,
                    rug_aviso_ref=record.rug_aviso_ref or "",
                )
        except IntegrityError as exc:
            raise DoubleFinanceError(
                f"Invoice {record.invoice_uuid} already has an active financing."
            ) from exc
        return _to_record(row)

    def set_status(self, invoice_uuid: str, status: str) -> None:
        from django.utils import timezone

        rows = FinancedInvoice.objects.filter(invoice_uuid=invoice_uuid, status__in=_ACTIVE)
        closed = status in (FinancedInvoice.Status.REPAID, FinancedInvoice.Status.CANCELLED)
        rows.update(status=status, **({"closed_at": timezone.now()} if closed else {}))


class InMemoryRegistryAdapter(RegistryAdapter):
    """Dependency-free fake with the same active-uniqueness guarantee (tests)."""

    def __init__(self) -> None:
        self._rows: list[RegistryRecord] = []

    def find_active(self, invoice_uuid: str) -> Optional[RegistryRecord]:
        for r in self._rows:
            if r.invoice_uuid == invoice_uuid and r.status in _ACTIVE:
                return r
        return None

    def register(self, record: RegistryRecord) -> RegistryRecord:
        if self.find_active(record.invoice_uuid) is not None:
            raise DoubleFinanceError(
                f"Invoice {record.invoice_uuid} already has an active financing."
            )
        record.status = record.status or "pending"
        self._rows.append(record)
        return record

    def set_status(self, invoice_uuid: str, status: str) -> None:
        for r in self._rows:
            if r.invoice_uuid == invoice_uuid and r.status in _ACTIVE:
                r.status = status
