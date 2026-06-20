"""
Score every invoice and add two contrasting cases so the demo shows the engine
actually *deciding*, not just rubber-stamping.

    python manage.py seed_risk_demo

- Assesses all existing invoices (e.g. the strong ACME/Siemens one → APPROVE).
- Adds one REVIEW invoice and one DECLINE invoice with explicit weak signals.
  If the receivables demo has been seeded (`seed_demo`), these reuse the
  supplier wallet so the financeable one can still be paid on-chain.

Safe to re-run; uses get_or_create on the invoice references.
"""
import datetime
from decimal import Decimal

from django.core.management.base import BaseCommand

from apps.invoices.models import Invoice
from apps.risk import services

try:
    from apps.xrpl_gateway.models import XrplWallet
except Exception:  # pragma: no cover - app always present, defensive only
    XrplWallet = None

# Explicit signal overrides chosen to land in the REVIEW and DECLINE bands.
REVIEW_SIGNALS = dict(
    buyer_credit_score=62, buyer_days_beyond_terms=8,
    seller_dilution_rate=0.08, seller_tenure_months=14, invoice_authenticity=0.9,
    buyer_confirmed=True, term_days=75,
    buyer_concentration_pct=0.2, seller_concentration_pct=0.2,
    sector_risk=0.4, tariff_exposure=0.4, fx_volatility=0.3,
)
DECLINE_SIGNALS = dict(
    buyer_credit_score=45, buyer_days_beyond_terms=20,
    seller_dilution_rate=0.15, seller_tenure_months=6, invoice_authenticity=0.75,
    buyer_confirmed=False, term_days=100,
    buyer_concentration_pct=0.4, seller_concentration_pct=0.4,
    sector_risk=0.6, tariff_exposure=0.6, fx_volatility=0.5,
)


class Command(BaseCommand):
    help = "Score all invoices and add a REVIEW + DECLINE demo case."

    def handle(self, *args, **options):
        w = self.stdout.write
        supplier_addr = ""
        if XrplWallet is not None:
            wallet = XrplWallet.objects.filter(label="supplier").first()
            supplier_addr = wallet.address if wallet else ""

        contrasts = [
            ("RISK-DEMO-REVIEW", "Grupo Textil del Norte", "Acme Retail Corp",
             Decimal("18500.00"), 45, REVIEW_SIGNALS),
            ("RISK-DEMO-DECLINE", "Nuevo Mundo Foods", "Discount Imports LLC",
             Decimal("12750.00"), 30, DECLINE_SIGNALS),
        ]
        for ref, creditor, debtor, amount, days, signals in contrasts:
            due = datetime.date.today() + datetime.timedelta(days=days)
            invoice, created = Invoice.objects.get_or_create(
                reference=ref,
                defaults=dict(
                    debtor_name=debtor, creditor_name=creditor, amount=amount,
                    currency="USD", creditor_address=supplier_addr,
                    advance_rate=Decimal("0.95"), due_date=due,
                    status=Invoice.Status.DRAFT,
                ),
            )
            services.assess_invoice(invoice, overrides=signals, sync_advance_rate=True)
            w(f"  {ref}: {'created' if created else 'exists'} -> assessed")

        # Score everything else with live (stub) signals.
        scored = 0
        for invoice in Invoice.objects.exclude(reference__startswith="RISK-DEMO-"):
            services.assess_invoice(invoice, sync_advance_rate=True)
            scored += 1

        w(self.style.SUCCESS(f"\nRisk demo seeded OK  ({scored} live-scored + 2 contrasts)"))
        for a in services.RiskAssessment.objects.select_related("invoice").all():
            w(f"  {a.invoice.reference:<20} {a.decision:<8} score {a.score}  advance {a.recommended_advance_rate}")
