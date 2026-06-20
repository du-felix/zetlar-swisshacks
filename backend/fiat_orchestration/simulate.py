"""Runnable, end-to-end happy-path simulation.

    python -m fiat_orchestration            # from the backend/ directory

Walks one invoice through the whole flow against the in-memory SQLite DB and the
stub partner + stub vault, printing each stage, the settlements, the final
double-entry ledger, and the full audit trail.

`make_webhook` builds a *signed* partner webhook so the signature path is
actually exercised — it is reused by the tests.
"""
from __future__ import annotations

import json
from decimal import Decimal

from .config import DEFAULT, AMINA, BAAS, ProviderConfig
from .db import Database
from .domain import Currency, Money
from .onchain import StubVaultGateway
from .orchestrator import FiatOrchestrator
from .providers import AminaBankProvider, BaasProvider, hmac_sign


def build_orchestrator(provider_name: str = "amina", *, fail_fx_times: int = 0):
    """Wire a fresh orchestrator with an in-memory DB and the chosen stub partner."""
    db = Database(":memory:")
    if provider_name == "amina":
        cfg = AMINA
        provider = AminaBankProvider(cfg, fail_fx_times=fail_fx_times)
    else:
        cfg = BAAS
        provider = BaasProvider(cfg, fail_fx_times=fail_fx_times)
    orch = FiatOrchestrator(db, provider, StubVaultGateway(), DEFAULT)
    return orch, provider, cfg


def make_webhook(provider_name: str, cfg: ProviderConfig, *, event_id: str,
                 vref: str, amount: Money) -> tuple[dict[str, str], bytes]:
    """Build a signed partner webhook (provider-specific payload shape)."""
    if provider_name == "amina":
        body = {
            "eventId": event_id, "type": "payment.received",
            "account": {"iban": vref},
            "amount": {"value": str(amount.amount), "currency": amount.currency.value},
        }
    else:
        body = {
            "id": event_id, "event": "transfer.received",
            "data": {"accountId": vref, "amount": str(amount.amount),
                     "currency": amount.currency.value},
        }
    raw = json.dumps(body).encode()
    sig = hmac_sign(cfg.webhook_secret, raw)
    return {cfg.webhook_sig_header: sig}, raw


def _print_ledger(orch: FiatOrchestrator) -> None:
    print("\n  Ledger balances (DEBIT positive):")
    for (account, currency), bal in sorted(orch.repo.account_balances().items()):
        if bal != 0:
            print(f"    {account:<24} {bal:>16,.2f} {currency}")


def run(provider_name: str = "amina") -> None:
    print(f"=== zetlar fiat-orchestration — happy path ({provider_name}) ===\n")
    orch, provider, cfg = build_orchestrator(provider_name)

    # 1. ALLOCATE -------------------------------------------------------------
    invoice_id, exporter_id = "INV-1001", "EXP-MX-77"
    expected = Money(Decimal("48500.00"), Currency.USD)
    va = orch.on_invoice_approved(
        invoice_id=invoice_id, exporter_id=exporter_id,
        expected=expected, payout_currency=Currency.MXN, fee_bps=300)
    print(f"1. ALLOCATE  vIBAN {va.iban} (provider={va.provider}) for {invoice_id}, "
          f"expecting {expected}")

    # 2 + 3. COLLECT -> WEBHOOK ----------------------------------------------
    vref = va.iban if provider_name == "amina" else va.provider_account_ref
    headers, raw = make_webhook(provider_name, cfg, event_id="evt-buyer-001",
                                vref=vref, amount=expected)
    print("2. COLLECT   buyer sends a normal bank transfer to the vIBAN")
    res = orch.handle_webhook(headers=headers, raw_body=raw)
    print(f"3. WEBHOOK   verified + reconciled -> {res.status} ({res.detail})")

    # 4 + 5. SETTLE -> PAYOUT (outbox) ---------------------------------------
    print("4. SETTLE    fiat -> RLUSD -> MXNB, vault repaid on-chain")
    print("5. PAYOUT    MXN to exporter via SPEI")
    orch.process_outbox()

    # 6. RECONCILE + LEDGER ---------------------------------------------------
    intent = orch.repo.get_intent_by_vaccount(va.id)
    print(f"\n6. LIFECYCLE invoice {invoice_id} -> {intent.status.value}")
    print("   Settlements:")
    for leg in ("FIAT_TO_RLUSD", "RLUSD_TO_MXNB"):
        from .domain import SettlementLeg
        s = orch.repo.get_settlement(intent.id, SettlementLeg(leg))
        if s:
            print(f"     {s.leg.value:<14} {s.src} -> {s.dst}  [{s.status.value}] tx={s.onchain_tx}")
    _print_ledger(orch)

    print("\n  Audit trail:")
    for r in orch.repo.audit_trail(intent.id):
        arrow = f"{r['from_state'] or '·'} -> {r['to_state']}"
        print(f"    {arrow:<28} {r['detail']}")
    print("\n=== done ===")


if __name__ == "__main__":  # pragma: no cover
    run("amina")
