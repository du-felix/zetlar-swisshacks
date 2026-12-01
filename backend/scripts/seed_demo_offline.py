"""
Offline demo seed — populates the DB with realistic invoices + agent decisions so
the dashboard (Overview, Pipeline → Invoice detail, Agent) renders fully WITHOUT
touching XRPL/Devnet. Reuses real validated Testnet tx hashes for authenticity.

Run:  cd backend && python3 scripts/seed_demo_offline.py
"""
import os
import sys
import django
from decimal import Decimal
from datetime import timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.utils import timezone  # noqa: E402
from apps.invoices.models import Invoice  # noqa: E402
from apps.agent.models import AgentPolicy, AgentDecision  # noqa: E402

# Real validated XRPL Testnet hashes (from backend/scripts/demo_onchain.py run).
H = {
    "advance": "E1D4837C2BBD6AF2C505F163F6F325AD6F30DBDA0B30E07A7919863F606F2D78",
    "mint": "6761A583955C235C1D07EE5098FA75B869BA3D9BFAA605FAC1BC0A18E15EDDF0",
    "ripple": "DE34C5946D9903D3BF070D621649406A61997F57562B4B1551A239E503517E4A",
    "trust1": "50CCC112AD4276662A91D25055F699E5EABEEB7606F0329F7E891D4955065CCD",
    "trust2": "26729CD5BEBBA5277F8A7C6537FF0E71FF822FBEEDAADBFAA8DC455702C509EF",
}
EXPORTER_ADDR = "rhsRkNkYkMquNnUZCJvJ22oNqy3HVQrHaP"


def reset():
    AgentDecision.objects.all().delete()
    Invoice.objects.all().delete()


def mk(ref, exporter, buyer, amount, status, days_due, adv=Decimal("0.90"), onchain=True, fx=True):
    now = timezone.now()
    inv = Invoice(
        reference=ref,
        debtor_name=buyer,
        debtor_country="US",
        creditor_name=exporter,
        creditor_country="MX",
        amount=Decimal(amount),
        currency="USD",
        status=status,
        due_date=(now + timedelta(days=days_due)).date(),
        creditor_address=EXPORTER_ADDR,
        advance_rate=adv,
        payout_currency="MXN" if fx else "USD",
        issuer_rfc="EXP" + ref[-6:].replace("-", "") + "MX",
        receiver_rfc="",
        cfdi_uuid="A1B2C3D4-" + ref.replace("-", "") + "-CFDI",
    )
    if status in ("financed", "settled") and onchain:
        principal = (Decimal(amount) * adv).quantize(Decimal("0.01"))
        inv.financed_amount = principal
        inv.fx_rate = Decimal("18.00") if fx else None
        inv.payout_amount = (principal * Decimal("18.00")).quantize(Decimal("0.01")) if fx else principal
        inv.financed_by = "agent"
        inv.loan_id = "loan_" + ref.replace("-", "").lower()
        inv.financing_tx_hash = H["advance"]
        inv.fx_tx_hash = H["mint"] if fx else ""
        inv.receivable_mpt_id = "00" + ref.replace("-", "") + "MPT0033"
        inv.receivable_mint_tx_hash = H["mint"]
        inv.attestation_tx_hash = H["ripple"]
        inv.attestation_hash = "9f2c" + ref.replace("-", "") + "ab71e004c5d2"
        inv.contract_tx_hash = H["trust1"]
        inv.contract_hash = "7a13" + ref.replace("-", "") + "ee90c1f3"
        inv.contract_accepted = True
        inv.contract_accept_tx_hash = H["trust2"]
        inv.financed_at = now - timedelta(days=max(1, 60 - days_due))
    if status == "settled":
        inv.settlement_tx_hash = H["advance"]
        inv.settled_at = now - timedelta(days=1)
    inv.save()
    return inv


def decision(inv, action, rule, rationale, amount=None, inputs=None, onchain=False):
    d = AgentDecision(
        invoice=inv,
        invoice_reference=inv.reference if inv else (inputs or {}).get("ref", ""),
        action=action,
        rule=rule,
        rationale=rationale,
        amount=Decimal(amount) if amount else None,
        inputs=inputs or {},
        trigger="loop",
    )
    if onchain and inv:
        d.tx_hash = H["advance"]
        d.loan_id = inv.loan_id or ("loan_" + inv.reference.replace("-", "").lower())
        d.mpt_issuance_id = inv.receivable_mpt_id or ("00" + inv.reference.replace("-", "") + "MPT0033")
    d.save()
    return d


def main():
    reset()
    pol = AgentPolicy.load()
    pol.enabled = True
    pol.min_score = Decimal("70")
    pol.max_advance_per_invoice = Decimal("300000")
    pol.max_advance_per_cycle = Decimal("500000")
    pol.pool_cost_apr = Decimal("0.0600")
    pol.save()

    rows = [
        # ref, exporter, buyer, amount, status, days_due
        ("INV-2041", "Hortalizas del Bajío SA", "Sysco Foods Corp.", "53889", "financed", 41),
        ("INV-2038", "Aluminio Monterrey SA", "Ford Motor Company", "34667", "settled", 0),
        ("INV-2043", "Textiles Puebla SC", "Target Corporation", "14167", "financed", 52),
        ("INV-2044", "AutoPartes Saltillo SA", "General Motors LLC", "92000", "financed", 47),
        ("INV-2047", "Café Veracruz Export", "Starbucks Trading Co.", "21500", "financed", 58),
        ("INV-2050", "Aguacates Michoacán SA", "Kroger Co.", "68250", "draft", 60),
        ("INV-2051", "Cerámica Talavera SC", "Williams-Sonoma Inc.", "9800", "draft", 60),
        ("INV-2052", "Berries Jalisco SAPI", "Walmart Inc.", "415000", "draft", 60),
    ]
    inv = {}
    for ref, exp, buy, amt, st, dd in rows:
        inv[ref] = mk(ref, exp, buy, amt, st, dd)

    # Agent decisions — the explainable audit trail (newest first by created order).
    decision(inv["INV-2041"], "ACTED", "AUTO_FUND",
             "Score 87/100, KYC credential active, net spread 12.4% clears the 6% hurdle. Funded 90% advance from the lender pool.",
             amount="48500",
             inputs={"principal_usd": 48500, "score": 87, "default_probability": 0.009,
                     "net_spread_apr": 0.124, "term_days": 60, "implied_apr": 0.184, "pool_cost_apr": 0.06,
                     "expected_loss_apr": 0.006}, onchain=True)
    decision(inv["INV-2043"], "ACTED", "AUTO_FUND",
             "Score 81/100, buyer Target confirmed on-chain, net spread 11.1%. Funded within per-cycle cap.",
             amount="12750",
             inputs={"principal_usd": 12750, "score": 81, "default_probability": 0.012,
                     "net_spread_apr": 0.111, "term_days": 60, "implied_apr": 0.17, "pool_cost_apr": 0.06,
                     "expected_loss_apr": 0.008}, onchain=True)
    decision(inv["INV-2044"], "ACTED", "AUTO_FUND",
             "Score 79/100, GM is investment-grade obligor, net spread 10.6%. Funded 90% advance.",
             amount="82800",
             inputs={"principal_usd": 82800, "score": 79, "default_probability": 0.011,
                     "net_spread_apr": 0.106, "term_days": 60, "implied_apr": 0.165, "pool_cost_apr": 0.06,
                     "expected_loss_apr": 0.0077}, onchain=True)
    decision(inv["INV-2047"], "ACTED", "AUTO_FUND",
             "Score 84/100, Starbucks obligor, net spread 11.8%. Funded.",
             amount="19350",
             inputs={"principal_usd": 19350, "score": 84, "default_probability": 0.01,
                     "net_spread_apr": 0.118, "term_days": 60, "implied_apr": 0.176, "pool_cost_apr": 0.06,
                     "expected_loss_apr": 0.007}, onchain=True)
    decision(inv["INV-2052"], "BLOCKED", "MAX_PER_INVOICE_EXCEEDED",
             "Advance of $373,500 exceeds the $300,000 per-invoice limit. Held back for manual review.",
             inputs={"principal_usd": 373500, "score": 76, "default_probability": 0.015,
                     "net_spread_apr": 0.098, "term_days": 60})
    decision(inv["INV-2050"], "BLOCKED", "BELOW_MIN_SCORE",
             "Score 64/100 is below the 70 auto-fund floor — buyer Kroger lacks a confirmed on-chain attestation. Skipped auto-funding.",
             inputs={"principal_usd": 61425, "score": 64, "default_probability": 0.028,
                     "net_spread_apr": 0.072, "term_days": 60})
    decision(inv["INV-2051"], "SKIPPED", "NO_KYC_CREDENTIAL",
             "Exporter Cerámica Talavera has no on-chain EXPORTER_KYC credential yet. Awaiting issuance.",
             inputs={"principal_usd": 8820, "score": 71, "default_probability": 0.018,
                     "net_spread_apr": 0.089, "term_days": 60})

    print(f"Seeded {Invoice.objects.count()} invoices, {AgentDecision.objects.count()} agent decisions.")
    print("financed:", Invoice.objects.filter(status="financed").count(),
          "settled:", Invoice.objects.filter(status="settled").count(),
          "draft:", Invoice.objects.filter(status="draft").count())


if __name__ == "__main__":
    main()
