"""
One-command live demo driver.

    python manage.py seed_demo --reset   # once, stands up the protocol on Devnet
    python manage.py demo                 # arm the agent + run one autonomous cycle

Prints every agent decision in plain English with its on-chain proof (tx hash +
Devnet explorer link), so the whole thesis — autonomous, guardrailed, on-chain
funding — is visible in a single terminal during the pitch.

    python manage.py demo --reseed        # full on-chain reseed first (slow), then run
"""
from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand

from apps.agent import engine
from apps.agent.models import AgentDecision, AgentPolicy
from apps.invoices.models import Invoice
from apps.xrpl_gateway.models import LendingPool


class Command(BaseCommand):
    help = "Arm the autonomous agent and run one on-chain funding cycle (live demo)."

    def add_arguments(self, parser):
        parser.add_argument("--reseed", action="store_true", help="Full on-chain reseed first (slow).")

    def handle(self, *args, **options):
        w = self.stdout.write
        tx_base = settings.XRPL_EXPLORER_TX_BASE

        if options["reseed"]:
            call_command("seed_demo", "--reset")

        if not LendingPool.current():
            w(self.style.ERROR("No pool on-chain yet. Run: python manage.py seed_demo --reset"))
            return

        # Arm the agent (idempotent).
        policy = AgentPolicy.objects.first() or AgentPolicy.objects.create()
        policy.enabled = True
        policy.save()
        w(self.style.HTTP_INFO(
            f"\nAgent armed · min score {policy.min_score:.0f} · "
            f"per-invoice cap ${policy.max_advance_per_invoice:,.0f} · "
            f"per-cycle cap ${policy.max_advance_per_cycle:,.0f}\n"
        ))

        before = AgentDecision.objects.count()
        result = engine.run_cycle(trigger="live-demo")
        s = result.get("summary", result)

        w(self.style.SUCCESS(
            f"Cycle complete — considered {s.get('considered')}, funded {s.get('funded')} "
            f"(free liquidity left ${float(s.get('available_after', 0)):,.0f})\n"
        ))

        for d in AgentDecision.objects.filter(id__gt=before).order_by("id"):
            mark = "✓ FUNDED" if d.action == "ACTED" else f"✗ {d.action}"
            w(f"  {mark}  {d.invoice_reference}  ({d.rule})")
            w(f"     {d.rationale}")
            if d.tx_hash:
                w(self.style.HTTP_INFO(f"     ↳ {tx_base}{d.tx_hash}"))
            w("")

        funded = Invoice.objects.filter(status=Invoice.Status.FINANCED)
        total = sum(float(i.financed_amount or 0) for i in funded)
        w(self.style.SUCCESS(
            f"On-chain: {funded.count()} loans live, ${total:,.0f} advanced from the vault.\n"
            "Open the cockpit → Agent tab to show the same feed in the UI."
        ))
