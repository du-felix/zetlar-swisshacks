"""
Run the autonomous financing agent.

    python manage.py run_agent --once              # single pass, then exit
    python manage.py run_agent                     # background loop (default 15s)
    python manage.py run_agent --interval 10       # poll every 10 seconds
    python manage.py run_agent --max-cycles 20     # stop after N cycles

The loop watches for DRAFT invoices that clear the underwriting gate and funds
them on-chain within its guardrails, printing each decision as it happens. This
is the "agent" pillar of the Ripple challenge: an autonomous actor executing
on-ledger transactions inside institutional spending/compliance/audit controls.
"""
import time

from django.core.management.base import BaseCommand

from apps.agent import engine
from apps.agent.models import AgentDecision


class Command(BaseCommand):
    help = "Run the autonomous financing agent (one pass or a polling loop)."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Run a single cycle then exit.")
        parser.add_argument("--interval", type=float, default=15.0, help="Seconds between cycles.")
        parser.add_argument("--max-cycles", type=int, default=0, help="Stop after N cycles (0 = forever).")

    def handle(self, *args, **opts):
        w = self.stdout.write
        once = opts["once"]
        interval = opts["interval"]
        max_cycles = opts["max_cycles"]

        w(self.style.SUCCESS("zetlar agent starting" + (" (single pass)" if once else f" (every {interval}s)")))
        cycle = 0
        try:
            while True:
                cycle += 1
                summary = engine.run_cycle(trigger="loop")
                self._print_cycle(cycle, summary)
                if once or (max_cycles and cycle >= max_cycles):
                    break
                time.sleep(interval)
        except KeyboardInterrupt:
            w(self.style.WARNING("\nagent stopped."))

    def _print_cycle(self, cycle: int, summary: dict):
        w = self.stdout.write
        if not summary.get("enabled", True):
            w(self.style.WARNING(f"[cycle {cycle}] {summary.get('detail', 'disabled')}"))
            return
        if "detail" in summary:
            w(self.style.WARNING(f"[cycle {cycle}] {summary['detail']}"))
            return
        considered = summary["considered"]
        funded = summary["funded"]
        head = f"[cycle {cycle}] considered {considered}, funded {funded}"
        w(self.style.SUCCESS(head) if funded else head)
        for d in AgentDecision.objects.filter(id__in=summary.get("decision_ids", [])):
            tag = {"ACTED": self.style.SUCCESS, "BLOCKED": self.style.WARNING,
                   "ERROR": self.style.ERROR}.get(d.action, lambda x: x)
            w("  " + tag(f"{d.action:<8} {d.invoice_reference:<16} {d.rationale}"))
            if d.tx_hash:
                w(f"           tx {d.tx_hash}")
