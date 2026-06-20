from decimal import Decimal
from unittest import mock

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


from apps.invoices import confirmation as C


class DocumentTest(TestCase):
    def test_document_is_deterministic_and_has_assignment_clause(self):
        inv = make_invoice(reference="INV-DOC")
        doc1 = C.build_document(inv)
        doc2 = C.build_document(inv)
        self.assertEqual(doc1, doc2)
        self.assertIn("INV-DOC", doc1)
        self.assertIn("ACME Corp", doc1)          # buyer
        self.assertIn("Zetlar SA", doc1)          # seller
        self.assertIn("pay float directly", doc1.lower().replace("  ", " "))


class OpenEnvelopeTest(TestCase):
    def test_open_creates_pending_envelope_with_two_tokens(self):
        inv = make_invoice(reference="INV-OPEN")
        conf = C.open_envelope(inv)
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PENDING)
        self.assertTrue(conf.buyer_token)
        self.assertTrue(conf.bank_token)
        self.assertNotEqual(conf.buyer_token, conf.bank_token)
        self.assertEqual(conf.credential_type, "INVOICE_CONFIRMED_INV-OPEN")
        self.assertEqual(len(conf.document_hash), 64)

    def test_open_is_idempotent(self):
        inv = make_invoice(reference="INV-IDEM")
        first = C.open_envelope(inv)
        second = C.open_envelope(inv)
        self.assertEqual(first.pk, second.pk)
        self.assertEqual(first.buyer_token, second.buyer_token)


class SignTest(TestCase):
    def setUp(self):
        self.inv = make_invoice(reference="INV-SIGN")
        self.conf = C.open_envelope(self.inv)

    def test_first_signature_partially_signs(self):
        conf, role = C.sign(self.conf.buyer_token, "Jane Buyer")
        self.assertEqual(role, "buyer")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PARTIALLY_SIGNED)
        self.assertEqual(conf.buyer_signer_name, "Jane Buyer")
        self.assertIsNotNone(conf.buyer_signed_at)

    @mock.patch.object(C, "_anchor_on_chain")
    def test_second_signature_confirms_and_anchors(self, anchor):
        C.sign(self.conf.buyer_token, "Jane Buyer")
        conf, role = C.sign(self.conf.bank_token, "BBVA Trade Desk")
        self.assertEqual(role, "bank")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.CONFIRMED)
        anchor.assert_called_once()

    def test_decline_sets_declined_and_does_not_anchor(self):
        with mock.patch.object(C, "_anchor_on_chain") as anchor:
            conf, _ = C.sign(self.conf.buyer_token, "Jane Buyer", decision="decline")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.DECLINED)
        anchor.assert_not_called()

    def test_unknown_token_raises(self):
        with self.assertRaises(C.ConfirmationError):
            C.sign("not-a-real-token", "Nobody")

    def test_empty_name_on_sign_raises(self):
        with self.assertRaises(C.ConfirmationError):
            C.sign(self.conf.buyer_token, "   ")

    def test_invalid_decision_raises(self):
        with self.assertRaises(C.ConfirmationError):
            C.sign(self.conf.buyer_token, "Jane Buyer", decision="abstain")

    @mock.patch.object(C, "_anchor_on_chain")
    def test_re_signing_confirmed_envelope_is_noop(self, anchor):
        # Sign buyer then bank → CONFIRMED with exactly one anchor call.
        C.sign(self.conf.buyer_token, "Jane Buyer")
        C.sign(self.conf.bank_token, "BBVA Trade Desk")
        self.assertEqual(anchor.call_count, 1)
        # Re-POST the buyer token → should be a strict no-op.
        conf, role = C.sign(self.conf.buyer_token, "Jane Buyer Again")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.CONFIRMED)
        self.assertEqual(anchor.call_count, 1)  # anchor NOT called again

    @mock.patch.object(C, "_anchor_on_chain")
    def test_signing_declined_envelope_does_not_revive(self, anchor):
        # Decline via buyer token, then attempt to sign with bank token.
        C.sign(self.conf.buyer_token, "Jane Buyer", decision="decline")
        conf, role = C.sign(self.conf.bank_token, "BBVA Trade Desk")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.DECLINED)
        anchor.assert_not_called()

    @mock.patch.object(C, "_anchor_on_chain")
    def test_duplicate_role_sign_is_noop(self, anchor):
        # Buyer signs twice — second call must not re-stamp or change status.
        C.sign(self.conf.buyer_token, "Jane Buyer")
        conf, role = C.sign(self.conf.buyer_token, "Jane Buyer Duplicate")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PARTIALLY_SIGNED)
        conf.refresh_from_db()
        # Name should still be the first one.
        self.assertEqual(conf.buyer_signer_name, "Jane Buyer")
        anchor.assert_not_called()


from apps.invoices import confirmation as C2
from apps.invoices.financing import FinancingError, _ensure_confirmed


class GateTest(TestCase):
    def test_no_confirmation_raises(self):
        inv = make_invoice(reference="INV-GATE-1")
        with self.assertRaises(FinancingError):
            _ensure_confirmed(inv)

    def test_pending_confirmation_raises(self):
        inv = make_invoice(reference="INV-GATE-2")
        C2.open_envelope(inv)
        inv.refresh_from_db()
        with self.assertRaises(FinancingError):
            _ensure_confirmed(inv)

    def test_confirmed_passes(self):
        inv = make_invoice(reference="INV-GATE-3")
        conf = C2.open_envelope(inv)
        conf.status = InvoiceConfirmation.Status.CONFIRMED
        conf.save()
        inv.refresh_from_db()
        self.assertIsNone(_ensure_confirmed(inv))  # does not raise


class AnchorTest(TestCase):
    def test_anchor_is_best_effort_when_wallets_missing(self):
        # No XrplWallet rows exist → anchor must swallow and not raise.
        inv = make_invoice(reference="INV-ANCHOR")
        conf = C.open_envelope(inv)
        C._anchor_on_chain(conf)  # must not raise
        conf.refresh_from_db()
        self.assertFalse(conf.credential_accepted)

    def test_anchor_records_tx_on_success(self):
        from apps.xrpl_gateway.models import XrplWallet
        XrplWallet.objects.create(label="bank", address="rBank", seed="sBank")
        XrplWallet.objects.create(label="exp", address="rExporter", seed="sExp")
        inv = make_invoice(reference="INV-OK")
        conf = C.open_envelope(inv)
        fake = mock.Mock(validated=True, tx_hash="HASH123")
        with mock.patch("apps.invoices.confirmation.services.issue_credential", return_value=fake), \
             mock.patch("apps.invoices.confirmation.services.accept_credential") as acc:
            C._anchor_on_chain(conf)
        conf.refresh_from_db()
        self.assertEqual(conf.credential_tx_hash, "HASH123")
        self.assertTrue(conf.credential_accepted)
        acc.assert_called_once()


import json

from rest_framework.test import APIClient


class EndpointTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.inv = make_invoice(reference="INV-API")

    def test_operator_opens_envelope_and_gets_links(self):
        r = self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertIn("/confirm/", body["buyer_link"])
        self.assertIn("/confirm/", body["bank_link"])
        self.assertEqual(body["confirmation"]["status"], "pending")

    def test_opening_emails_buyer_and_bank(self):
        from django.core import mail

        from .models import ConfirmationEmail

        r = self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        body = r.json()
        # Receipts returned to the seller name each party — but not their tokens/links.
        roles = sorted(e["role"] for e in body["emails"])
        self.assertEqual(roles, ["bank", "buyer"])
        for e in body["emails"]:
            self.assertNotIn("token", json.dumps(e).lower())
        # Two messages "sent" (console backend) and two rows persisted to the outbox.
        self.assertEqual(len(mail.outbox), 2)
        conf = self.inv.confirmation
        emails = ConfirmationEmail.objects.filter(confirmation=conf)
        self.assertEqual(emails.count(), 2)
        # The buyer's link reaches the buyer's inbox, the bank's link the bank's.
        buyer = emails.get(role=ConfirmationEmail.Role.BUYER)
        self.assertIn(conf.buyer_token, buyer.link)
        bank = emails.get(role=ConfirmationEmail.Role.BANK)
        self.assertIn(conf.bank_token, bank.link)
        self.assertNotIn(conf.bank_token, buyer.link)

    def test_operator_outbox_lists_sent_emails_with_links(self):
        self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        r = self.client.get("/api/invoices/confirmation-outbox/")
        self.assertEqual(r.status_code, 200, r.content)
        emails = r.json()["emails"]
        self.assertEqual(len(emails), 2)
        conf = self.inv.confirmation
        by_role = {e["role"]: e for e in emails}
        # Operator (super-admin) sees the actual signing links — the codes.
        self.assertIn(conf.buyer_token, by_role["buyer"]["link"])
        self.assertIn(conf.bank_token, by_role["bank"]["link"])
        # And the surrounding context to act on it.
        self.assertEqual(by_role["buyer"]["invoice_reference"], self.inv.reference)
        self.assertFalse(by_role["buyer"]["signed"])

    def test_outbox_surfaces_signer_name_and_signed_at(self):
        self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        conf = self.inv.confirmation
        self.client.post(
            f"/api/confirm/{conf.buyer_token}/sign/",
            {"signer_name": "Jane Buyer", "decision": "sign"}, format="json",
        )
        by_role = {e["role"]: e for e in self.client.get("/api/invoices/confirmation-outbox/").json()["emails"]}
        # The signed party shows who signed and when.
        self.assertTrue(by_role["buyer"]["signed"])
        self.assertEqual(by_role["buyer"]["signer_name"], "Jane Buyer")
        self.assertIsNotNone(by_role["buyer"]["signed_at"])
        # The party that hasn't signed exposes the fields as empty/null, not missing.
        self.assertFalse(by_role["bank"]["signed"])
        self.assertEqual(by_role["bank"]["signer_name"], "")
        self.assertIsNone(by_role["bank"]["signed_at"])

    def test_counterparty_get_is_fiat_only(self):
        self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        conf = self.inv.confirmation
        r = self.client.get(f"/api/confirm/{conf.buyer_token}/")
        self.assertEqual(r.status_code, 200, r.content)
        body = r.json()
        self.assertEqual(body["role"], "buyer")
        self.assertIn("amount", body["document"])
        # No blockchain fields leak to the counterparty.
        blob = json.dumps(body).lower()
        for banned in ("credential", "tx_hash", "ledger", "xrpl", "wallet", "token"):
            self.assertNotIn(banned, blob)

    def test_both_sign_confirms_via_http(self):
        self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        conf = self.inv.confirmation
        r1 = self.client.post(
            f"/api/confirm/{conf.buyer_token}/sign/",
            {"signer_name": "Jane Buyer", "decision": "sign"}, format="json")
        self.assertEqual(r1.json()["status"], "partially_signed")
        with mock.patch("apps.invoices.confirmation._anchor_on_chain"):
            r2 = self.client.post(
                f"/api/confirm/{conf.bank_token}/sign/",
                {"signer_name": "BBVA Desk", "decision": "sign"}, format="json")
        self.assertEqual(r2.json()["status"], "confirmed")

    def test_unknown_token_404(self):
        r = self.client.get("/api/confirm/nope/")
        self.assertEqual(r.status_code, 404)


from apps.invoices import confirmation as Ctier
from apps.invoices.confirmation import BUYER_ONLY_ADVANCE_PENALTY, effective_advance_rate


class TierModeTest(TestCase):
    def test_buyer_only_confirms_with_buyer_alone_no_anchor(self):
        inv = make_invoice(reference="INV-BO")
        conf = Ctier.open_envelope(inv, InvoiceConfirmation.Mode.BUYER_ONLY)
        self.assertEqual(conf.mode, InvoiceConfirmation.Mode.BUYER_ONLY)
        with mock.patch.object(Ctier, "_anchor_on_chain") as anchor:
            c, role = Ctier.sign(conf.buyer_token, "Jane Buyer")
        self.assertEqual(role, "buyer")
        self.assertEqual(c.status, InvoiceConfirmation.Status.CONFIRMED)
        anchor.assert_not_called()  # buyer-only carries no bank attestation to anchor

    def test_buyer_and_bank_needs_both_and_anchors(self):
        inv = make_invoice(reference="INV-BB")
        conf = Ctier.open_envelope(inv, InvoiceConfirmation.Mode.BUYER_AND_BANK)
        with mock.patch.object(Ctier, "_anchor_on_chain") as anchor:
            c1, _ = Ctier.sign(conf.buyer_token, "Jane Buyer")
            self.assertEqual(c1.status, InvoiceConfirmation.Status.PARTIALLY_SIGNED)
            anchor.assert_not_called()
            c2, _ = Ctier.sign(conf.bank_token, "Bank Desk")
        self.assertEqual(c2.status, InvoiceConfirmation.Status.CONFIRMED)
        anchor.assert_called_once()

    def test_effective_advance_rate_rewards_bank(self):
        inv = make_invoice(reference="INV-RATE")  # advance_rate default 0.95
        Ctier.open_envelope(inv, InvoiceConfirmation.Mode.BUYER_AND_BANK)
        inv.refresh_from_db()
        bank_rate = effective_advance_rate(inv)
        conf = inv.confirmation
        conf.mode = InvoiceConfirmation.Mode.BUYER_ONLY
        conf.save()
        inv.refresh_from_db()
        only_rate = effective_advance_rate(inv)
        self.assertGreater(bank_rate, only_rate)
        self.assertEqual(bank_rate - only_rate, BUYER_ONLY_ADVANCE_PENALTY)

    def test_invalid_mode_raises(self):
        inv = make_invoice(reference="INV-BADMODE")
        with self.assertRaises(Ctier.ConfirmationError):
            Ctier.open_envelope(inv, "platinum")

    def test_mode_switch_while_pending(self):
        inv = make_invoice(reference="INV-SWITCH")
        c1 = Ctier.open_envelope(inv, InvoiceConfirmation.Mode.BUYER_AND_BANK)
        c2 = Ctier.open_envelope(inv, InvoiceConfirmation.Mode.BUYER_ONLY)
        self.assertEqual(c1.pk, c2.pk)
        self.assertEqual(c2.mode, InvoiceConfirmation.Mode.BUYER_ONLY)
