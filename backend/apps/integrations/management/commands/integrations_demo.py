"""
End-to-end demo of the Integration Marketplace, fully offline (STUB connector).

    python manage.py integrations_demo
    python manage.py integrations_demo --connector facturama --limit 10

Shows the origination loop the moat depends on: connect to a tool where the
exporter's invoices already live → pull CFDIs straight from source → pre-screen
→ verify (SAT gate) → underwrite (risk) → emit a financing-eligible event that a
partner widget would render as a "get paid today" offer.
"""
from __future__ import annotations

from django.core.management.base import BaseCommand

from apps.integrations import registry
from apps.integrations.base import ConnectorConfig
from apps.integrations.events import FinancingEligibleEvent, subscribe
from apps.integrations.pipeline import ingest_invoice


class Command(BaseCommand):
    help = "Pull invoices from a connector (stub), underwrite each, emit offers."

    def add_arguments(self, parser):
        parser.add_argument("--connector", default="facturama")
        parser.add_argument("--limit", type=int, default=50)
        parser.add_argument(
            "--assume-validated",
            action="store_true",
            help=(
                "Inject a risk override marking the CFDI SAT-validated, to show the "
                "APPROVE/offer path offline. Demo's fabricated UUIDs legitimately fail "
                "SAT's real 'No Encontrado' check — use this only against fixtures."
            ),
        )

    def handle(self, *args, **opts):
        key = opts["connector"]
        self.stdout.write(self.style.MIGRATE_HEADING(f"\nIntegration Marketplace demo — connector: {key}\n"))

        # A subscriber that mimics pushing an offer back into the partner tool.
        offers: list[FinancingEligibleEvent] = []

        def on_eligible(event: FinancingEligibleEvent):
            if event.is_offerable:
                offers.append(event)

        subscribe(on_eligible)

        conn = registry.build(key, ConnectorConfig(tenant_id="demo", live=False))
        if not conn.authenticate():
            self.stderr.write("authentication failed")
            return

        invoices = conn.pull_invoices(limit=opts["limit"])
        self.stdout.write(f"Pulled {len(invoices)} CFDI(s) from {conn.descriptor.display_name}\n")

        for inv in invoices:
            tag = f"  {inv.uuid[:8]}…  {inv.issuer.rfc} → {inv.recipient.name or inv.recipient.rfc}"
            money = f"{inv.total} {inv.currency}"
            if not inv.looks_financeable:
                self.stdout.write(self.style.WARNING(f"{tag}  {money}  SKIP (not a deferred open receivable)"))
                continue
            overrides = (
                {"cfdi_valid": True, "invoice_authenticity": 1.0, "buyer_confirmed": True}
                if opts["assume_validated"]
                else None
            )
            event = ingest_invoice(inv, risk_overrides=overrides)
            style = self.style.SUCCESS if event.is_offerable else self.style.NOTICE
            rate = event.recommended_advance_rate or "—"
            self.stdout.write(style(
                f"{tag}  {money}  {event.decision} (band {event.risk_band}, advance {rate}) "
                f"verified={event.verified}"
            ))

        self.stdout.write(self.style.MIGRATE_HEADING(
            f"\n{len(offers)} 'get paid today' offer(s) ready to render inline.\n"
        ))
