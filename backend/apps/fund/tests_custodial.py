from decimal import Decimal
from unittest import mock

from django.test import TestCase

from apps.fund import services as fsvc
from apps.fund.models import StructuredPool
from apps.invoices.management.commands import seed_demo
from apps.xrpl_gateway.models import Lender, LendingPool, XrplWallet


class SeedCustodianTest(TestCase):
    def test_custodian_is_a_demo_label(self):
        # The custodian wallet must be tracked so `seed_demo --reset` clears it.
        self.assertIn("custodian", seed_demo.DEMO_LABELS)


def _ok(tx="TX123"):
    return mock.Mock(validated=True, engine_result="tesSUCCESS", tx_hash=tx)


def _pool() -> StructuredPool:
    lp = LendingPool.objects.create(
        vault_id="VAULT1", loan_broker_id="BROKER1", asset_currency="USD",
        issuer_address="rIssuer", broker_address="rBroker",
    )
    return StructuredPool.objects.create(lending_pool=lp)


class SeniorDepositCustodialTest(TestCase):
    def setUp(self):
        self.pool = _pool()
        XrplWallet.objects.create(label="issuer", address="rIssuer", seed="sIssuer")
        XrplWallet.objects.create(label="custodian", address="rCustodian", seed="sCustodian")

    def test_deposit_goes_through_custodian_not_a_new_wallet(self):
        with mock.patch.object(fsvc.xrpl, "create_funded_wallet") as faucet, \
             mock.patch.object(fsvc.xrpl, "set_trust_line", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "vault_deposit", return_value=_ok("DEP1")) as vd:
            result = fsvc.senior_deposit(self.pool, "JPMorgan", Decimal("100000"))

        faucet.assert_not_called()                       # investor never gets a wallet
        self.assertEqual(vd.call_args.args[0], "sCustodian")  # custodian is the depositor
        self.assertFalse(XrplWallet.objects.filter(label__startswith="senior:").exists())
        lender = Lender.objects.get(id=result["lender_id"])
        self.assertEqual(lender.address, "rCustodian")
        self.assertEqual(lender.deposited, Decimal("100000.00"))
        self.assertEqual(result["custodian_address"], "rCustodian")

    def test_failed_vault_deposit_raises_funderror(self):
        bad = mock.Mock(validated=False, engine_result="tecPATH_DRY", tx_hash="")
        with mock.patch.object(fsvc.xrpl, "set_trust_line", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "vault_deposit", return_value=bad):
            with self.assertRaises(fsvc.FundError):
                fsvc.senior_deposit(self.pool, "JPMorgan", Decimal("100000"))
