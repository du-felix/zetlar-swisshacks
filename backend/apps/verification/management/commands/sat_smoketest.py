"""
Point the REAL SAT CFDI validator at a real invoice and print what comes back.

    python manage.py sat_smoketest --issuer EKU9003173C9 --recipient XAXX010101000 \
        --total 100.00 --uuid <UUID> [--seal aB3dE9Zq]

No credentials needed — SAT's ConsultaCFDIService is public. Use this in the demo
to prove the underwriting gate reads real-world fiscal data (a real CFDI shows
"Vigente"; a made-up UUID shows "No Encontrado").
"""
from __future__ import annotations

from django.core.management.base import BaseCommand

from apps.verification.adapters import CfdiRef
from apps.verification.adapters.sat import LiveSatAdapter


class Command(BaseCommand):
    help = "Call SAT's public CFDI validation service for one invoice and print the result."

    def add_arguments(self, parser):
        parser.add_argument("--issuer", required=True, help="Issuer RFC (re)")
        parser.add_argument("--recipient", required=True, help="Recipient RFC (rr)")
        parser.add_argument("--total", required=True, help="Invoice total (tt)")
        parser.add_argument("--uuid", required=True, help="CFDI UUID / folio fiscal (id)")
        parser.add_argument("--seal", default="", help="Last 8 of the digital seal (fe)")
        parser.add_argument("--timeout", type=int, default=10)

    def handle(self, *args, **o):
        w = self.stdout.write
        ref = CfdiRef(o["issuer"], o["recipient"], o["total"], o["uuid"], o["seal"])
        w(self.style.MIGRATE_HEADING("Calling SAT ConsultaCFDIService (live, public)…"))
        res = LiveSatAdapter(timeout=o["timeout"]).consulta(ref)
        if res.error:
            w(self.style.ERROR(f"  SAT call failed: {res.error}"))
            return
        style = self.style.SUCCESS if res.is_vigente else self.style.WARNING
        w(style(f"  Estado              : {res.estado}"))
        w(f"  EsCancelable        : {res.es_cancelable}")
        w(f"  EstatusCancelacion  : {res.estatus_cancelacion}")
        w(f"  EFOS-flagged        : {res.efos_flagged}")
        w(f"  CodigoEstatus       : {res.codigo_estatus}")
        w(f"  cancellation_in_proc: {res.cancellation_in_process}")
        verdict = "would PASS the SAT gate" if (res.is_vigente and not res.efos_flagged
                                                and not res.cancellation_in_process) \
                  else "would BLOCK at the SAT gate"
        w(self.style.MIGRATE_LABEL(f"  → {verdict}"))
