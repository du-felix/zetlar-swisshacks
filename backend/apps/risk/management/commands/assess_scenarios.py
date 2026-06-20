"""
Run the buyer-anchored decisioning model across 5 archetypes and print a readable
report. This is the "scenario notebook" as a script:

    python manage.py assess_scenarios

Archetypes:
  (a) thin exporter + strong CONFIRMED buyer + insured   → APPROVE, high advance
  (b) strong exporter + UNCONFIRMED invoice              → REVIEW (hold)
  (c) RUG double-pledge hit                              → DECLINE (hard gate)
  (d) buyer concentration breach                         → limit throttled
  (e) post-advance cancellation                          → recourse, re-assess DECLINE

All numbers illustrative; assumptions live in apps/risk/weights.py.
"""
from __future__ import annotations

from decimal import Decimal

from django.core.management.base import BaseCommand

from apps.risk import economics
from apps.risk.decisioning import (
    Buyer,
    Context,
    Exporter,
    InvoiceForAssessment,
    assess_invoice,
)


def _print_result(w, title, result):
    w("")
    w(f"━━━ {title} ━━━")
    w(f"  decision        : {result.decision}")
    w(f"  score           : {result.score}/100")
    w(f"  advance_rate    : {result.advance_rate:.2%}")
    w(f"  limit           : ${result.limit:,.0f}")
    w(f"  expected_loss   : ${result.expected_loss:,.2f}")
    w(f"  priced_spread   : {result.priced_spread:.2%} (annualised, net)")
    w(f"  requires_insur. : {result.requires_insurance}")
    layers = result.breakdown.get("layers", {})
    for name, d in layers.items():
        w(f"    layer {name:<17}: {d['score']:>5}/100  (w={d['weight']})")
    for r in result.reasons:
        w(f"  • {r}")


class Command(BaseCommand):
    help = "Run the 5 decisioning archetypes and print a report."

    def handle(self, *args, **options):
        w = self.stdout.write
        w(self.style.MIGRATE_HEADING("Buyer-anchored decisioning — scenario run"))

        # (a) thin exporter + strong confirmed buyer + insured → APPROVE high advance
        _print_result(w, "(a) thin exporter + strong CONFIRMED buyer + insured",
            assess_invoice(
                InvoiceForAssessment(amount=Decimal("15000")),
                Buyer(name="Acme Retail Corp (US)", credit_score=90,
                      financials_available=True, payment_history_dbt=2, confirmed=True),
                Exporter(name="Nueva PyME MX", tenure_months=5, exports_per_year=6,
                         cfdi_history_depth=8),
                Context(insured=True, insurer="Allianz Trade"),
            ))

        # (b) strong exporter + unconfirmed invoice → REVIEW / hold
        _print_result(w, "(b) strong exporter + UNCONFIRMED invoice",
            assess_invoice(
                InvoiceForAssessment(amount=Decimal("40000")),
                Buyer(name="Mid-Market Buyer (US)", credit_score=78,
                      financials_available=True, payment_history_dbt=6, confirmed=False),
                Exporter(name="Veteran Exporter SA", tenure_months=60, exports_per_year=40,
                         cfdi_history_depth=300),
                Context(insured=False),
            ))

        # (c) RUG double-pledge hit → hard DECLINE
        _print_result(w, "(c) RUG double-pledge hit",
            assess_invoice(
                InvoiceForAssessment(amount=Decimal("22000"), rug_unpledged=False),
                Buyer(name="Strong Buyer (US)", credit_score=88,
                      financials_available=True, confirmed=True),
                Exporter(name="Exporter SA", tenure_months=30, exports_per_year=20,
                         cfdi_history_depth=120),
                Context(insured=True),
            ))

        # (d) buyer concentration breach → limit throttled to ~0
        _print_result(w, "(d) buyer concentration breach",
            assess_invoice(
                InvoiceForAssessment(amount=Decimal("30000")),
                Buyer(name="Over-Concentrated Buyer (US)", credit_score=85,
                      financials_available=True, payment_history_dbt=3, confirmed=True),
                Exporter(name="Exporter SA", tenure_months=24, exports_per_year=18,
                         cfdi_history_depth=90),
                Context(insured=True, buyer_exposure_pct=0.20),  # already at the 20% cap
            ))

        # (e) post-advance cancellation → recourse + re-assess DECLINE
        w("")
        w("━━━ (e) post-advance cancellation → recourse ━━━")
        good = assess_invoice(
            InvoiceForAssessment(amount=Decimal("18000")),
            Buyer(name="Buyer (US)", credit_score=86, financials_available=True, confirmed=True),
            Exporter(name="Exporter SA", tenure_months=20, exports_per_year=15, cfdi_history_depth=70),
            Context(insured=True),
        )
        w(f"  t0 (financed)   : {good.decision} @ {good.advance_rate:.2%}, limit ${good.limit:,.0f}")
        after = assess_invoice(
            InvoiceForAssessment(amount=Decimal("18000"), sat_vigente=False),  # SAT flipped to Cancelado
            Buyer(name="Buyer (US)", credit_score=86, financials_available=True, confirmed=True),
            Exporter(name="Exporter SA", tenure_months=20, exports_per_year=15, cfdi_history_depth=70),
            Context(insured=True),
        )
        w(f"  t1 (SAT cancel) : {after.decision} — {after.reasons[0]}")
        w("  → re-poll worker (apps.verification.repoll) marks the financing CANCELLED and")
        w("    triggers recourse against the exporter under the recourse clause.")

        # Insurance unit-economics, side by side.
        w("")
        w(self.style.MIGRATE_HEADING("Unit economics — $15k ticket, 60-day, 3% fee: with vs without cover"))
        cmp = economics.compare_insurance(
            face_value=15000, advance_rate_uninsured=0.85, advance_rate_insured=0.90, pd=0.03,
        )
        for label in ("uninsured", "insured"):
            e = cmp[label]["economics"]
            l = cmp[label]["expected_loss"]
            w(f"  {label:<9}: advance ${e['advance']:,.0f}  fee ${e['discount_fee']:,.0f}  "
              f"funding ${e['funding_cost']:,.0f}  insur ${e['insurance_cost']:,.0f}  "
              f"EL ${l['expected_loss']:,.0f}  → net ${e['net_profit']:,.0f}  "
              f"({e['net_spread_annualized']:.1%} ann.)")
        w("")
        w(self.style.SUCCESS("Scenario run complete."))
