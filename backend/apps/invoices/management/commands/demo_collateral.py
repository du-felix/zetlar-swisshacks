"""
Demonstrate the tokenized-receivable + fractional-share-collateral mechanic on
Devnet, end to end, both outcomes:

    python manage.py demo_collateral

  * Tokenize a receivable into shares (its own XLS-33 MPT).
  * Escrow a NUMBER of shares to the pool as collateral — keep the rest.
  * REPAY path  → after the lock window, the exporter CANCELS → reclaims shares.
  * DEFAULT path→ the pool reveals the fulfillment, FINISHES → claims the shares.

Uses the seeded issuer / exporter / broker wallets. Requires `seed_demo` first.
"""
import time

from django.core.management.base import BaseCommand

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import XrplWallet


def _u(tx):
    return f"https://devnet.xrpl.org/transactions/{tx}"


class Command(BaseCommand):
    help = "Demo: tokenize a receivable, pledge a fraction of shares, then release and claim."

    def handle(self, *args, **opts):
        w = self.stdout.write
        try:
            issuer = XrplWallet.objects.get(label="issuer")
            exporter = XrplWallet.objects.get(label="exporter")
            broker = XrplWallet.objects.get(label="broker")
        except XrplWallet.DoesNotExist:
            w(self.style.ERROR("Run `python manage.py seed_demo --reset` first."))
            return

        def tokenize(label, total):
            w(self.style.SUCCESS(f"\n● {label}: tokenize receivable into {total} shares"))
            tok = services.create_invoice_token(issuer.seed, exporter.address, exporter.seed, total)
            jid = tok.created_id
            services.authorize_mpt(broker.seed, jid)
            w(f"  issuance {jid}  ({tok.engine_result})  {_u(tok.tx_hash)}")
            return jid

        # ---- Outcome 1: REPAY → release ------------------------------------
        jid1 = tokenize("Receivable #1 (will be REPAID)", 100)
        cond1, ful1 = services.make_condition()
        pledged = 80
        # cancel_after must be comfortably ahead of the ledger close time, or the
        # create is rejected (tecNO_PERMISSION). 60s is the smallest reliable window.
        esc = services.escrow_mpt(exporter.seed, broker.address, jid1, pledged, cond1, cancel_after_seconds=60)
        w(f"  pledge {pledged} shares → pool (keep {100 - pledged}).  escrow seq={esc.sequence}  {_u(esc.tx_hash)}")
        w(f"  exporter holds now: {services.mpt_balance(exporter.address, jid1)} shares (retained interest)")
        w("  …invoice is repaid; waiting out the 60s lock window, then releasing collateral…")
        time.sleep(62)
        rel = services.cancel_mpt_escrow(exporter.seed, exporter.address, esc.sequence)
        w(self.style.SUCCESS(f"  RELEASE ({rel.engine_result}): exporter reclaims {pledged} shares  {_u(rel.tx_hash)}"))
        w(f"  exporter holds now: {services.mpt_balance(exporter.address, jid1)} shares (whole receivable back)")

        # ---- Outcome 2: DEFAULT → claim ------------------------------------
        jid2 = tokenize("Receivable #2 (will DEFAULT)", 100)
        cond2, ful2 = services.make_condition()
        pledged2 = 70
        esc2 = services.escrow_mpt(exporter.seed, broker.address, jid2, pledged2, cond2, cancel_after_seconds=3600)
        w(f"  pledge {pledged2} shares → pool (keep {100 - pledged2}).  escrow seq={esc2.sequence}  {_u(esc2.tx_hash)}")
        w("  …invoice defaults; the pool reveals the fulfillment and claims the collateral…")
        fin = services.finish_mpt_escrow(broker.seed, exporter.address, esc2.sequence, cond2, ful2)
        w(self.style.SUCCESS(f"  CLAIM ({fin.engine_result}): pool takes {pledged2} shares  {_u(fin.tx_hash)}"))
        w(f"  pool holds now: {services.mpt_balance(broker.address, jid2)} shares  |  "
          f"exporter keeps: {services.mpt_balance(exporter.address, jid2)} shares")

        w(self.style.SUCCESS("\nFractional share-collateral demo complete ✓"))
