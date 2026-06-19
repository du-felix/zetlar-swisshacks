"""
Smoke-test connectivity to the configured XRP Ledger network.

    python manage.py xrpl_check

Prints the network, build version, and latest validated ledger index. Use this
first thing to confirm your environment can reach the ledger.
"""
from django.core.management.base import BaseCommand

from apps.xrpl_gateway import services


class Command(BaseCommand):
    help = "Check connectivity to the configured XRPL network."

    def handle(self, *args, **options):
        info = services.server_info()
        self.stdout.write(self.style.SUCCESS("Connected to XRPL ✓"))
        for key, value in info.items():
            self.stdout.write(f"  {key}: {value}")
