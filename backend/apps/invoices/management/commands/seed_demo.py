"""
Seed the full invoice-financing-on-XRPL demo end-to-end on Devnet.

    python manage.py seed_demo            # stand up the whole protocol + demo invoices
    python manage.py seed_demo --reset    # wipe prior demo data first, then reseed

Creates the on-chain DeFi stack the product runs on:
  * issuer        – issues the USD (RLUSD stand-in) and MXN demo tokens
  * mm            – market maker; seeds a real USD/MXN AMM (on-chain FX)
  * broker        – owns the XLS-65 vault + XLS-66 loan broker, posts cover
  * lender1/2     – deposit USD into the vault (the lender liquidity pool)
  * exporter      – the Mexican SME to be financed
  * buyer         – the US importer who repays at maturity

…and two demo invoices awaiting financing (one paid out in MXN via FX, one in
USD). After this, the UI's "Get paid today" funds the exporter on-chain.
"""
import datetime
import json
import time
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.fund import services as fund_services
from apps.fund.models import EngineRun, JuniorLender, StructuredPool
from apps.invoices import confirmation
from apps.invoices.models import Invoice
from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import Lender, LendingPool, XrplWallet

# Deliberate spacing between successive faucet-funded wallet creations so the
# public Devnet faucet doesn't rate-limit us (429) mid-seed.
FAUCET_PACING_SECONDS = 2

DEMO_LABELS = ["issuer", "mm", "broker", "lender1", "lender2", "exporter", "buyer", "bank", "custodian"]
DEMO_REFERENCES = [
    "INV-2026-0042", "INV-2026-0043", "INV-2026-0044", "INV-2026-0045", "INV-2026-0046",
]


def _hex(text: str) -> str:
    return text.encode("utf-8").hex()


class Command(BaseCommand):
    help = "Seed the full invoice-financing DeFi demo (vault + lending + AMM) on Devnet."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete prior demo data first.")

    def handle(self, *args, **options):
        usd = settings.XRPL_STABLECOIN_CURRENCY        # "USD"
        mxn = settings.XRPL_LOCAL_CURRENCY             # "MXN"
        peg = Decimal(settings.XRPL_FX_PEG)            # ~18 MXN per USD
        net = settings.XRPL_NETWORK
        w = self.stdout.write

        if options["reset"]:
            XrplWallet.objects.filter(label__in=DEMO_LABELS).delete()
            # Tranche wallets the structured pool faucets are labelled junior:* / senior:*.
            XrplWallet.objects.filter(label__startswith="junior:").delete()
            XrplWallet.objects.filter(label__startswith="senior:").delete()
            Invoice.objects.filter(reference__in=DEMO_REFERENCES).delete()
            EngineRun.objects.all().delete()
            JuniorLender.objects.all().delete()
            StructuredPool.objects.all().delete()
            LendingPool.objects.all().delete()
            Lender.objects.all().delete()
            w(self.style.WARNING("Reset: cleared prior demo wallets, invoices, pool, tranches, lenders."))

        if XrplWallet.objects.filter(label="broker").exists():
            w(self.style.WARNING("Already seeded (broker exists). Use --reset to redo."))
            return

        def make_wallet(label: str) -> XrplWallet:
            w(f"  funding {label} (faucet)…")
            funded = services.create_funded_wallet()
            wallet = XrplWallet.objects.create(
                label=label, address=funded.address, seed=funded.seed,
                public_key=funded.public_key, network=net,
            )
            # Pace successive faucet calls so the public Devnet faucet doesn't 429.
            time.sleep(FAUCET_PACING_SECONDS)
            return wallet

        # 1. Issuer — issues both demo tokens; DefaultRipple lets them circulate.
        w("Creating wallets…")
        issuer = make_wallet("issuer")
        services.enable_default_ripple(issuer.seed)

        mm = make_wallet("mm")
        broker = make_wallet("broker")
        lender1 = make_wallet("lender1")
        lender2 = make_wallet("lender2")
        exporter = make_wallet("exporter")
        buyer = make_wallet("buyer")
        bank = make_wallet("bank")   # buyer's bank — XLS-70 confirmation credential issuer
        custodian = make_wallet("custodian")  # qualified custodian — holds fund assets on behalf of investors

        # 2. Trust lines (each holder must trust the issuer before holding a token).
        w("Setting trust lines…")
        for wal, currencies in [
            (mm, [usd, mxn]), (broker, [usd]), (lender1, [usd]), (lender2, [usd]),
            (exporter, [usd, mxn]), (buyer, [usd]), (custodian, [usd]),
        ]:
            for cur in currencies:
                services.set_trust_line(wal.seed, cur, issuer.address)

        # 2b. On-chain KYC — issuer attests the exporter, exporter accepts (XLS-70
        #     Credentials). A public, verifiable credential the pool can check.
        w("Issuing on-chain KYC credential to exporter…")
        cred = services.issue_credential(issuer.seed, exporter.address)
        services.accept_credential(exporter.seed, issuer.address)
        w(f"  KYC credential {cred.engine_result} (EXPORTER_KYC) → exporter")

        # 3. Issuer mints the tokens out to the actors. The AMM is seeded DEEP so
        #    individual invoice conversions cause negligible slippage (the FX cost
        #    the exporter sees is then basically just the 0.5% pool fee).
        amm_usd = Decimal("10000000")          # 10M USD of FX depth
        amm_mxn = amm_usd * peg                 # 180M MXN
        w("Minting tokens…")
        services.send_iou(issuer.seed, mm.address, usd, issuer.address, str(amm_usd + 500000))
        services.send_iou(issuer.seed, mm.address, mxn, issuer.address, str(amm_mxn + 5000000))
        services.send_iou(issuer.seed, lender1.address, usd, issuer.address, "250000")
        services.send_iou(issuer.seed, lender2.address, usd, issuer.address, "150000")
        services.send_iou(issuer.seed, broker.address, usd, issuer.address, "60000")
        # Buyer holds plenty of USD so it can settle every demo invoice at maturity
        # (each settle = buyer pays the invoice face). Under-funding here causes
        # tecPATH_PARTIAL on settle once a few invoices are paid.
        services.send_iou(issuer.seed, buyer.address, usd, issuer.address, "5000000")

        # 4. AMM USD/MXN — the on-chain FX pool (~18 MXN per USD), seeded deep.
        w(f"Creating USD/{mxn} AMM ({amm_usd:,.0f} {usd} : {amm_mxn:,.0f} {mxn})…")
        amm = services.create_amm(
            mm.seed, issuer.address, usd, str(amm_usd), mxn, str(amm_mxn), trading_fee=500
        )
        w(f"  AMM {amm.engine_result} {amm.tx_hash[:16]}")

        # 5. XLS-65 vault — the lender liquidity pool (holds USD).
        w("Creating liquidity vault (XLS-65)…")
        vault = services.create_vault(broker.seed, usd, issuer.address, data=_hex("Float USD liquidity pool"))
        vault_id = vault.created_id
        w(f"  vault {vault.engine_result} id={vault_id}")

        # 6. Lenders deposit USD into the vault.
        w("Lenders depositing into the pool…")
        services.vault_deposit(lender1.seed, vault_id, usd, issuer.address, "250000")
        services.vault_deposit(lender2.seed, vault_id, usd, issuer.address, "150000")
        Lender.objects.create(name="Anchor Yield Fund", address=lender1.address, deposited=Decimal("250000"))
        Lender.objects.create(name="Sierra Capital Partners", address=lender2.address, deposited=Decimal("150000"))

        # 7. XLS-66 loan broker on the vault + first-loss cover.
        w("Creating loan broker (XLS-66) + posting cover…")
        lb = services.create_loan_broker(broker.seed, vault_id, data=_hex("Float loan broker"))
        broker_id = lb.created_id
        services.loan_broker_cover_deposit(broker.seed, broker_id, usd, issuer.address, "50000")
        w(f"  broker {lb.engine_result} id={broker_id}")

        # 8. Persist the protocol deployment.
        pool = LendingPool.objects.create(
            vault_id=vault_id, loan_broker_id=broker_id, asset_currency=usd,
            issuer_address=issuer.address, broker_address=broker.address, mm_address=mm.address,
        )

        # 8b. Structured product "Zetlar Yield" on top: tokenize the JUNIOR tranche
        #     (XLS-33 MPT issued by the fund manager/broker) and capitalise it as
        #     first-loss cover. Senior = the vault (400k); junior = 100k ⇒ 5× book.
        w("Tokenizing the junior tranche (XLS-33 MPT) + capitalising it…")
        jmeta = json.dumps({  # XLS-89d so explorers can discover it
            "ticker": "ZYJ", "name": "Zetlar Yield Junior",
            "desc": "First-loss equity tranche of the Zetlar export-receivables pool",
            "icon": "https://zetlar.com/zyj.png", "asset_class": "rwa", "issuer_name": "Zetlar",
        })
        jiss = services.create_mpt_issuance(broker.seed, metadata=jmeta.encode("utf-8").hex().upper())
        structured = StructuredPool.objects.create(
            lending_pool=pool, name="Zetlar Yield",
            junior_issuance_id=jiss.created_id or "", junior_issuer_address=broker.address,
            target_leverage=Decimal("5"), senior_coupon_apr=Decimal("0.10"),
            gross_spread_apr=Decimal("0.18"), mgmt_fee_apr=Decimal("0.02"),
            advance_rate=Decimal("0.90"), base_default_prob=Decimal("0.01"),
            recovery_rate=Decimal("0.20"), correlation=Decimal("0.05"),
            cycle_days=60, avg_invoice_face=Decimal("10000"),
        )
        # Float GP co-invests in first loss alongside a risk-seeking on-chain LP.
        fund_services.junior_deposit(structured, "Zetlar GP (sponsor)", Decimal("20000"))
        fund_services.junior_deposit(structured, "Cobalt Frontier Capital", Decimal("80000"))
        w(f"  junior tranche tokenized: 100,000 {usd} first-loss · JUNIOR MPT {jiss.created_id}")

        # 9. Demo invoices awaiting financing (Mexico → US export receivables).
        today = datetime.date.today()
        Invoice.objects.create(
            reference="INV-2026-0042", debtor_name="Walmart Inc.", debtor_country="US",
            creditor_name="Aguacates de Michoacán SA", creditor_country="MX",
            amount=Decimal("48000.00"), currency=usd, creditor_address=exporter.address,
            advance_rate=Decimal("0.95"), payout_currency=Invoice.Currency.MXN,
            due_date=today + datetime.timedelta(days=60), status=Invoice.Status.DRAFT,
        )
        Invoice.objects.create(
            reference="INV-2026-0043", debtor_name="Kroger Co.", debtor_country="US",
            creditor_name="Aguacates de Michoacán SA", creditor_country="MX",
            amount=Decimal("26500.00"), currency=usd, creditor_address=exporter.address,
            advance_rate=Decimal("0.95"), payout_currency=Invoice.Currency.USD,
            due_date=today + datetime.timedelta(days=45), status=Invoice.Status.DRAFT,
        )
        # Larger auto-parts / electronics receivables — these give the autonomous
        # agent real range: a headline advance, plus sizes that exercise the
        # liquidity + per-cycle spending guardrails.
        Invoice.objects.create(
            reference="INV-2026-0044", debtor_name="General Motors Co.", debtor_country="US",
            creditor_name="Aceros de Monterrey SA", creditor_country="MX",
            amount=Decimal("194000.00"), currency=usd, creditor_address=exporter.address,
            advance_rate=Decimal("0.95"), payout_currency=Invoice.Currency.USD,
            due_date=today + datetime.timedelta(days=60), status=Invoice.Status.DRAFT,
        )
        Invoice.objects.create(
            reference="INV-2026-0045", debtor_name="Ford Motor Company", debtor_country="US",
            creditor_name="Componentes Electrónicos del Norte SA", creditor_country="MX",
            amount=Decimal("128000.00"), currency=usd, creditor_address=exporter.address,
            advance_rate=Decimal("0.95"), payout_currency=Invoice.Currency.MXN,
            due_date=today + datetime.timedelta(days=60), status=Invoice.Status.DRAFT,
        )
        Invoice.objects.create(
            reference="INV-2026-0046", debtor_name="Tesla Inc.", debtor_country="US",
            creditor_name="Autopartes Saltillo SA", creditor_country="MX",
            amount=Decimal("265000.00"), currency=usd, creditor_address=exporter.address,
            advance_rate=Decimal("0.95"), payout_currency=Invoice.Currency.USD,
            due_date=today + datetime.timedelta(days=75), status=Invoice.Status.DRAFT,
        )

        # 10. Auto-confirm each demo invoice so the financing gate passes immediately.
        #     The second sign() triggers the best-effort XLS-70 on-chain anchor (bank
        #     issues a credential to the exporter); failures are swallowed — seeding
        #     never breaks even if the anchor can't run.
        w("Auto-confirming demo invoices (buyer + bank signatures)…")
        for ref in DEMO_REFERENCES:
            inv = Invoice.objects.get(reference=ref)
            conf = confirmation.open_envelope(inv)
            confirmation.sign(conf.buyer_token, f"{inv.debtor_name} AP")
            confirmation.sign(conf.bank_token, "Buyer's bank — trade desk")
            w(f"  confirmed {ref} (buyer + bank)")

        w(self.style.SUCCESS("\nDemo seeded ✓  (network: %s)" % net))
        w(f"  issuer:   {issuer.address}")
        w(f"  mm/AMM:   {mm.address}   (USD/{mxn} pool)")
        w(f"  vault:    {vault_id}")
        w(f"  broker:   {broker_id}  (cover 50,000 {usd})")
        w(f"  pool TVL: 400,000 {usd} from 2 lenders")
        w(f"  exporter: {exporter.address}")
        w(f"  buyer:    {buyer.address}")
        w(f"  invoices: {', '.join(DEMO_REFERENCES)}")
        w('\nOpen the app and click "Get paid today".')
