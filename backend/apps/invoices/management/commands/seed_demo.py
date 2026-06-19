"""
Seed the receivables-financing demo end-to-end on XRPL Testnet.

    python manage.py seed_demo            # create issuer/vault/supplier + the ACME invoice
    python manage.py seed_demo --reset    # wipe prior demo data first, then reseed

Creates three faucet-funded accounts (issuer, vault, supplier), issues a USD
stablecoin to the vault, sets the supplier's trust line, and creates one
30,000 USD invoice awaiting financing. After this, the UI's "Get paid now"
button funds the supplier on-chain in seconds.
"""
import datetime
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.invoices.models import Invoice
from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import XrplWallet

DEMO_LABELS = ["issuer", "vault", "supplier"]
DEMO_REFERENCE = "INV-2026-0042"
VAULT_MINT = "1000000"  # 1,000,000 USD of dry powder in the vault


class Command(BaseCommand):
    help = "Seed the receivables-financing demo (issuer/vault/supplier + one invoice) on Testnet."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete prior demo data first.")

    def handle(self, *args, **options):
        currency = settings.XRPL_STABLECOIN_CURRENCY
        w = self.stdout.write

        if options["reset"]:
            XrplWallet.objects.filter(label__in=DEMO_LABELS).delete()
            Invoice.objects.filter(reference=DEMO_REFERENCE).delete()
            w(self.style.WARNING("Reset: cleared prior demo wallets + invoice."))

        if XrplWallet.objects.filter(label="vault").exists():
            w(self.style.WARNING("Already seeded (vault exists). Use --reset to redo."))
            return

        # 1. Issuer — the stablecoin issuer ("the bank").
        w("Creating issuer wallet (faucet)…")
        issuer = services.create_funded_wallet()
        XrplWallet.objects.create(
            label="issuer", address=issuer.address, seed=issuer.seed,
            public_key=issuer.public_key, network="testnet",
        )
        w("  enabling DefaultRipple so the token can circulate…")
        services.enable_default_ripple(issuer.seed)

        # 2. Vault — institutional capital pool; trusts the issuer, holds minted USD.
        w("Creating vault wallet (faucet)…")
        vault = services.create_funded_wallet()
        XrplWallet.objects.create(
            label="vault", address=vault.address, seed=vault.seed,
            public_key=vault.public_key, network="testnet",
        )
        services.set_trust_line(vault.seed, currency, issuer.address)
        w(f"  minting {VAULT_MINT} {currency} into the vault…")
        services.send_iou(issuer.seed, vault.address, currency, issuer.address, VAULT_MINT)

        # 3. Supplier — the SME to be financed; needs a trust line to receive USD.
        w("Creating supplier wallet (faucet)…")
        supplier = services.create_funded_wallet()
        XrplWallet.objects.create(
            label="supplier", address=supplier.address, seed=supplier.seed,
            public_key=supplier.public_key, network="testnet",
        )
        services.set_trust_line(supplier.seed, currency, issuer.address)

        # 4. The demo invoice — 30,000 USD, due in 60 days, awaiting financing.
        due = datetime.date.today() + datetime.timedelta(days=60)
        Invoice.objects.create(
            reference=DEMO_REFERENCE,
            debtor_name="Siemens Mobility GmbH",
            creditor_name="Cascade Robotics",
            amount=Decimal("30000.00"),
            currency=currency,
            creditor_address=supplier.address,
            advance_rate=Decimal("0.98"),
            due_date=due,
            status=Invoice.Status.DRAFT,
        )

        w(self.style.SUCCESS("\nDemo seeded ✓"))
        w(f"  issuer:   {issuer.address}")
        w(f"  vault:    {vault.address}  ({VAULT_MINT} {currency})")
        w(f"  supplier: {supplier.address}")
        w(f"  invoice:  {DEMO_REFERENCE} — 30,000 {currency}, due {due}")
        w('\nOpen the app and click "Get paid now".')
