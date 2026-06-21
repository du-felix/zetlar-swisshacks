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


from apps.fund.models import JuniorLender


class JuniorDepositCustodialTest(TestCase):
    def setUp(self):
        self.pool = _pool()
        self.pool.junior_issuance_id = "MPT1"
        self.pool.junior_issuer_address = "rBroker"
        self.pool.save()
        XrplWallet.objects.create(label="issuer", address="rIssuer", seed="sIssuer")
        XrplWallet.objects.create(label="broker", address="rBroker", seed="sBroker")
        XrplWallet.objects.create(label="custodian", address="rCustodian", seed="sCustodian")

    def test_junior_capital_held_by_custodian(self):
        with mock.patch.object(fsvc.xrpl, "create_funded_wallet") as faucet, \
             mock.patch.object(fsvc.xrpl, "set_trust_line", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "loan_broker_cover_deposit", return_value=_ok("COVER1")) as cover, \
             mock.patch.object(fsvc.xrpl, "authorize_mpt", return_value=_ok()) as auth, \
             mock.patch.object(fsvc.xrpl, "send_mpt", return_value=_ok("MINT1")) as mint:
            result = fsvc.junior_deposit(self.pool, "Equity Partner", Decimal("20000"))

        faucet.assert_not_called()
        self.assertEqual(auth.call_args.args[0], "sCustodian")    # custodian opts in to JUNIOR MPT
        self.assertEqual(mint.call_args.args[1], "rCustodian")    # JUNIOR MPT minted TO the custodian
        self.assertEqual(cover.call_args.args[0], "sBroker")      # broker posts the cover
        jl = JuniorLender.objects.get(id=result["junior_lender_id"])
        self.assertEqual(jl.address, "rCustodian")
        self.assertEqual(jl.committed, Decimal("20000.00"))
        self.assertEqual(result["junior_tokens"], 20000)
        self.assertFalse(XrplWallet.objects.filter(label__startswith="junior:").exists())


from rest_framework.test import APIClient


class SeniorRedeemTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.pool = _pool()
        XrplWallet.objects.create(label="issuer", address="rIssuer", seed="sIssuer")
        XrplWallet.objects.create(label="custodian", address="rCustodian", seed="sCustodian")
        self.lender = Lender.objects.create(name="JPMorgan", address="rCustodian", deposited=Decimal("100000.00"))

    def test_redeem_withdraws_via_custodian_and_decrements(self):
        with mock.patch.object(fsvc.xrpl, "vault_withdraw", return_value=_ok("WD1")) as wd, \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()):
            r = self.client.post("/api/fund/senior/redeem/",
                                 {"lender_id": self.lender.id, "amount": "40000"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(wd.call_args.args[0], "sCustodian")     # custodian withdraws
        self.lender.refresh_from_db()
        self.assertEqual(self.lender.deposited, Decimal("60000.00"))
        self.assertEqual(r.json()["redeemed"], "40000.00")

    def test_redeem_more_than_held_is_400(self):
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": self.lender.id, "amount": "999999"}, format="json")
        self.assertEqual(r.status_code, 400, r.content)

    def test_redeem_unknown_lender_is_404(self):
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": 99999, "amount": "10"}, format="json")
        self.assertEqual(r.status_code, 404, r.content)

    def test_redeem_non_positive_is_400(self):
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": self.lender.id, "amount": "0"}, format="json")
        self.assertEqual(r.status_code, 400, r.content)

    def test_failed_withdraw_is_502(self):
        bad = mock.Mock(validated=False, engine_result="tecNO_LINE", tx_hash="")
        with mock.patch.object(fsvc.xrpl, "vault_withdraw", return_value=bad):
            r = self.client.post("/api/fund/senior/redeem/",
                                 {"lender_id": self.lender.id, "amount": "10000"}, format="json")
        self.assertEqual(r.status_code, 502, r.content)

    def test_redeem_non_custodial_lender_is_404(self):
        other = Lender.objects.create(name="Direct LP", address="rSomeoneElse", deposited=Decimal("5000.00"))
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": other.id, "amount": "100"}, format="json")
        self.assertEqual(r.status_code, 404, r.content)
