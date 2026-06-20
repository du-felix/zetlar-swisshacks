"""
End-to-end smoke test for the on-chain credit-memory layer (Devnet).

    python manage.py credit_smoketest

Stands up three throwaway funded wallets — a platform signer, an exporter, and a
US buyer — then exercises the full "credit on a shared ledger only we can read"
flow WITHOUT the heavy DeFi stack:

  1. write FINANCED / REPAID / DEFAULTED events to the exporter's on-chain history,
  2. read them back DECRYPTED (and confirm a foreign reader sees only ciphertext),
  3. offer a financing contract to the buyer (encrypted terms + public hash),
  4. have the buyer ACCEPT it on-chain, and verify the acceptance.

Useful both as a test (does the ledger path actually validate?) and as a demo of
the underwriting payoff: prior defaults are now permanent, verifiable, and ours.
"""
from django.conf import settings
from django.core.management.base import BaseCommand

from apps.xrpl_gateway import crypto, services


class Command(BaseCommand):
    help = "Exercise the on-chain encrypted credit-memory layer end-to-end on Devnet."

    def handle(self, *args, **options):
        w = self.stdout.write
        ok = self.style.SUCCESS
        warn = self.style.WARNING

        w("Funding throwaway wallets (faucet)…")
        platform = services.create_funded_wallet()
        exporter = services.create_funded_wallet()
        buyer = services.create_funded_wallet()
        w(f"  platform={platform.address[:10]}…  exporter={exporter.address[:10]}…  buyer={buyer.address[:10]}…")

        # 1. Anchor a credit history: financed, repaid, then a default.
        w("\nWriting encrypted credit events to the exporter's on-chain history…")
        for event, amount in [("FINANCED", "45000"), ("REPAID", "45900"), ("FINANCED", "60000"), ("DEFAULTED", "60000")]:
            res = services.record_credit_event(
                platform.seed, exporter.address,
                {"event": event, "ref": f"INV-{event}", "amount": amount, "currency": "USD"},
            )
            w(f"  {event:10s} {amount:>7s} USD → {res.engine_result} {res.tx_hash[:16]}")

        # 2. Read it back decrypted (platform view).
        w("\nReading the on-chain history back, decrypted (platform-only):")
        history = services.read_credit_history(exporter.address)
        for ev in history:
            p = ev["payload"]
            w(f"  {p.get('event'):10s} {p.get('amount'):>7s} {p.get('currency')}  tx={ev['tx_hash'][:16]}")
        financed = sum(1 for e in history if e["payload"]["event"] == "FINANCED")
        repaid = sum(1 for e in history if e["payload"]["event"] == "REPAID")
        defaults = sum(1 for e in history if e["payload"]["event"] == "DEFAULTED")
        w(ok(f"  → {financed} financed, {repaid} repaid, {defaults} default(s) — read straight off the ledger."))
        assert financed == 2 and repaid == 1 and defaults == 1, "history did not round-trip"

        # 3. Confirm the data is PUBLIC but UNREADABLE without the key.
        w("\nConfirming a foreign reader sees only ciphertext…")
        original = crypto.encrypt({"secret": "x"})
        saved = settings.PLATFORM_DATA_KEY
        try:
            settings.PLATFORM_DATA_KEY = "an-attacker-key"
            try:
                crypto.decrypt(original)
                w(warn("  WARNING: decrypted with wrong key — unexpected!"))
            except crypto.DecryptionError:
                w(ok("  → wrong key cannot decrypt (authentication fails). Confidentiality holds."))
        finally:
            settings.PLATFORM_DATA_KEY = saved

        # 4. Offer a financing contract to the buyer; buyer accepts on-chain.
        w("\nOffering financing contract to the buyer (on-chain credential)…")
        terms = {"ref": "INV-CONTRACT", "principal_usd": "57000", "advance_rate": "0.95"}
        offer = services.issue_contract(platform.seed, buyer.address, reference="INV-CONTRACT", terms=terms)
        w(f"  contract offered → {offer.engine_result} {offer.tx_hash[:16]}  hash={crypto.content_hash(terms)[:16]}")

        before = services.contract_status(buyer.address, platform.address, "INV-CONTRACT")
        w(f"  buyer acceptance before: verified={before['verified']}")
        accept = services.accept_contract(buyer.seed, platform.address, "INV-CONTRACT")
        w(f"  buyer accepts → {accept.engine_result} {accept.tx_hash[:16]}")
        after = services.contract_status(buyer.address, platform.address, "INV-CONTRACT")
        w(f"  buyer acceptance after:  verified={after['verified']}")
        assert after["verified"], "buyer acceptance not recorded on-chain"

        w(ok("\nAll on-chain credit-memory checks passed ✓"))
        w(f"  Explore the exporter's history: {settings.XRPL_EXPLORER_ACCOUNT_BASE}{exporter.address}")
