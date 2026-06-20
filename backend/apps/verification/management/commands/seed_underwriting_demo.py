"""
Seed the full underwriting NARRATIVE: one invoice per story beat, each run through
the end-to-end pipeline (verify → buyer-anchored assess) so the dashboard shows the
gate actually deciding.

    python manage.py seed_underwriting_demo

Beats:
  • clean       → APPROVE, advance rate written onto the invoice (fundable)
  • efos        → DECLINE (issuer EFOS-blacklisted)
  • cancelled   → DECLINE (SAT Cancelado)
  • rug_pledge  → DECLINE (already pledged in RUG — fraud designed out)
  • settled     → DECLINE (Complemento de Pago already settled it)
Plus a post-advance cancellation → recourse demonstration.

Safe to re-run (get_or_create on references; pipeline upserts the records).
"""
from __future__ import annotations

import datetime
from decimal import Decimal

from django.core.management.base import BaseCommand

from apps.invoices.models import Invoice
from apps.risk.decisioning import Buyer, Context, Exporter
from apps.verification.adapters import CfdiRef, StubSatAdapter
from apps.verification.adapters.scenarios import scenario_adapters
from apps.verification.pipeline import underwrite_invoice
from apps.verification.repoll import repoll_invoice
from apps.verification.verifier import InvoiceInput, register_financing

# Deterministic hero parties for the fundable beat (don't rely on stub RNG in a demo):
# thin exporter + strong CONFIRMED US buyer + insured → APPROVE, high advance.
HERO_BUYER = Buyer(name="Acme Retail Corp (US)", credit_score=90,
                   financials_available=True, payment_history_dbt=2, confirmed=True)
HERO_EXPORTER = Exporter(name="Grupo Textil del Norte", tenure_months=6,
                         exports_per_year=8, cfdi_history_depth=12)
HERO_CONTEXT = Context(insured=True, insurer="Allianz Trade")

BEATS = [
    ("UW-DEMO-CLEAN", "clean", "Acme Retail Corp", "Grupo Textil del Norte", "100000.00"),
    ("UW-DEMO-EFOS", "efos", "Discount Imports LLC", "Fantasma Servicios SA", "42000.00"),
    ("UW-DEMO-CANCELLED", "cancelled", "Midwest Foods Inc", "Alimentos del Sur", "67500.00"),
    ("UW-DEMO-RUGPLEDGE", "rug_pledge", "BlueOcean Retail", "Pesquera del Pacífico", "88000.00"),
    ("UW-DEMO-SETTLED", "settled", "Northwind Traders", "Maquinaria Bajío", "100000.00"),
]


class Command(BaseCommand):
    help = "Seed the full verify→assess underwriting narrative (one invoice per beat)."

    def handle(self, *args, **options):
        w = self.stdout.write
        w(self.style.MIGRATE_HEADING("Seeding underwriting demo narrative\n"))

        for idx, (ref, scenario, buyer, exporter, total) in enumerate(BEATS):
            uuid = f"{idx}0000000-0000-4000-8000-000000000abc"
            due = datetime.date.today() + datetime.timedelta(days=60)
            invoice, _ = Invoice.objects.get_or_create(
                reference=ref,
                defaults=dict(
                    debtor_name=buyer, creditor_name=exporter,
                    amount=Decimal(total), currency="USD",
                    cfdi_uuid=uuid, issuer_rfc="EKU9003173C9", receiver_rfc="XAXX010101000",
                    due_date=due, status=Invoice.Status.DRAFT,
                ),
            )
            # The clean beat uses explicit hero parties so it ALWAYS approves;
            # blocked beats fail at the gate regardless of who the parties are.
            parties = dict(buyer=HERO_BUYER, exporter=HERO_EXPORTER, context=HERO_CONTEXT) \
                if scenario == "clean" else {}
            result = underwrite_invoice(invoice, adapters=scenario_adapters(scenario), **parties)
            tag = "FUNDABLE" if result["fundable"] else "blocked"
            w(f"  {ref:<20} [{scenario:<10}] → {result['decision']:<8} "
              f"({tag}) advance {result['advance_rate']:.2%}")
            w(f"      {result['reasons'][0] if result['reasons'] else ''}")

        # Post-advance cancellation → recourse.
        w("")
        w(self.style.MIGRATE_HEADING("Post-advance cancellation → recourse"))
        clean = Invoice.objects.get(reference="UW-DEMO-CLEAN")
        inv_in = InvoiceInput(
            cfdi=CfdiRef("EKU9003173C9", "XAXX010101000", str(clean.amount), clean.cfdi_uuid),
            amount=clean.amount, currency="USD",
        )
        created, _, msg = register_financing(inv_in, lender="OurFund (DevNet)")
        w(f"  t0: financed UW-DEMO-CLEAN — {msg}")
        recourse = repoll_invoice(inv_in.cfdi, sat=StubSatAdapter(estado="Cancelado"))
        w(f"  t1: SAT re-poll → still_valid={recourse.still_valid}, "
          f"recourse_required={recourse.recourse_required}")
        w(f"      {recourse.reasons[0]}")

        w("")
        w(self.style.SUCCESS("Underwriting demo seeded. "
                             "GET /api/underwrite/invoices/<id>/ to inspect any beat."))
