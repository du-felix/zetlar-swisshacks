from decimal import Decimal

from django.test import TestCase

from apps.invoices.models import Invoice, InvoiceConfirmation


def make_invoice(**kw) -> Invoice:
    defaults = dict(
        reference="INV-T1", debtor_name="ACME Corp", creditor_name="Zetlar SA",
        amount=Decimal("100000.00"), currency="USD", creditor_address="rExporter",
    )
    defaults.update(kw)
    return Invoice.objects.create(**defaults)


class InvoiceConfirmationModelTest(TestCase):
    def test_defaults_and_both_signed(self):
        inv = make_invoice()
        conf = InvoiceConfirmation.objects.create(
            invoice=inv, document_hash="abc",
            buyer_token="bt", bank_token="kt",
            credential_type="INVOICE_CONFIRMED_INV-T1",
        )
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PENDING)
        self.assertFalse(conf.both_signed)
        self.assertIs(inv.confirmation, conf)  # reverse OneToOne accessor
