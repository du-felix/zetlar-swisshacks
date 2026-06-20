"""Edge-case tests for the fiat-orchestration framework.

Runnable two ways:
    pytest fiat_orchestration/test_orchestration.py        # from backend/
    python -m fiat_orchestration.test_orchestration         # no pytest needed

Covers: happy path (both providers / both payout currencies), underpayment,
overpayment, duplicate webhook, late payment, bad signature, FX-leg failure +
retry, and the hard anti-double-settlement constraint.
"""
from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from .db import DuplicateError, new_id, now
from .domain import (
    Currency,
    IntentStatus,
    Money,
    Settlement,
    SettlementLeg,
    SettlementStatus,
    VAccountStatus,
)
from .providers.base import SignatureError
from .simulate import build_orchestrator, make_webhook

USD = Currency.USD
EXPECTED = Money(Decimal("48500.00"), USD)


def _allocate(orch, *, payout=Currency.MXN, due_offset_days=7):
    return orch.on_invoice_approved(
        invoice_id=new_id("INV"), exporter_id="EXP-MX-77", expected=EXPECTED,
        payout_currency=payout, fee_bps=300,
        due_date=now() + timedelta(days=due_offset_days))


def _pay(orch, provider_name, cfg, va, amount, *, event_id="evt-1", received_at=None):
    vref = va.iban if provider_name == "amina" else va.provider_account_ref
    headers, raw = make_webhook(provider_name, cfg, event_id=event_id, vref=vref, amount=amount)
    return orch.handle_webhook(headers=headers, raw_body=raw, received_at=received_at)


# --------------------------------------------------------------------------- #
def test_happy_path_amina_peso():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    res = _pay(orch, "amina", cfg, va, EXPECTED)
    assert res.status == "settling"
    orch.process_outbox()

    intent = orch.repo.get_intent_by_vaccount(va.id)
    assert intent.status is IntentStatus.PAID_OUT
    assert orch.repo.get_settlement(intent.id, SettlementLeg.FIAT_TO_RLUSD).status is SettlementStatus.CONFIRMED
    assert orch.repo.get_settlement(intent.id, SettlementLeg.RLUSD_TO_MXNB).status is SettlementStatus.CONFIRMED
    # vIBAN retired
    assert orch.repo.get_vaccount(va.id).status is VAccountStatus.CLOSED
    # on-chain mirror nets to zero; fee retained as fiat
    bals = orch.repo.account_balances()
    assert bals.get(("ONCHAIN_RLUSD", "RLUSD"), Decimal(0)) == 0
    assert bals.get(("ONCHAIN_MXNB", "MXNB"), Decimal(0)) == 0
    assert bals[("FEES_INCOME", "USD")] == Decimal("-1455.00")   # credit = income


def test_provider_swap_baas_usd_payout():
    # Same core logic, different partner + USD payout (no peso leg).
    orch, provider, cfg = build_orchestrator("baas")
    va = _allocate(orch, payout=Currency.USD)
    res = _pay(orch, "baas", cfg, va, EXPECTED)
    assert res.status == "settling"
    orch.process_outbox()
    intent = orch.repo.get_intent_by_vaccount(va.id)
    assert intent.status is IntentStatus.PAID_OUT
    assert orch.repo.get_settlement(intent.id, SettlementLeg.FIAT_TO_RLUSD).status is SettlementStatus.CONFIRMED
    assert orch.repo.get_settlement(intent.id, SettlementLeg.RLUSD_TO_MXNB) is None  # no peso leg


def test_underpayment_routes_to_exception():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    res = _pay(orch, "amina", cfg, va, Money(Decimal("48000.00"), USD))  # short by 500
    assert res.status == "exception"
    intent = orch.repo.get_intent_by_vaccount(va.id)
    assert intent.status is IntentStatus.EXCEPTION
    # no settlement attempted
    assert orch.repo.get_settlement(intent.id, SettlementLeg.FIAT_TO_RLUSD) is None
    # parked in suspense
    assert orch.repo.count_ledger_memo(intent.id, "suspense") == 1
    orch.process_outbox()  # nothing enqueued -> still EXCEPTION
    assert orch.repo.get_intent_by_vaccount(va.id).status is IntentStatus.EXCEPTION


def test_overpayment_routes_to_exception():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    res = _pay(orch, "amina", cfg, va, Money(Decimal("49000.00"), USD))  # over by 500
    assert res.status == "exception"
    assert orch.repo.get_intent_by_vaccount(va.id).status is IntentStatus.EXCEPTION


def test_duplicate_webhook_is_idempotent():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    first = _pay(orch, "amina", cfg, va, EXPECTED, event_id="evt-dup")
    second = _pay(orch, "amina", cfg, va, EXPECTED, event_id="evt-dup")  # same id
    assert first.status == "settling"
    assert second.status == "duplicate"
    intent = orch.repo.get_intent_by_vaccount(va.id)
    # collection booked exactly once
    assert orch.repo.count_ledger_memo(intent.id, "collection") == 1
    orch.process_outbox()
    assert orch.repo.get_intent_by_vaccount(va.id).status is IntentStatus.PAID_OUT
    # payout booked exactly once
    assert orch.repo.count_ledger_memo(intent.id, "payout") == 1


def test_late_payment_still_settles():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch, due_offset_days=-3)               # already past due
    res = _pay(orch, "amina", cfg, va, EXPECTED, received_at=now())
    assert res.status == "settling"
    assert res.detail == "LATE"
    orch.process_outbox()
    assert orch.repo.get_intent_by_vaccount(va.id).status is IntentStatus.PAID_OUT


def test_bad_signature_is_rejected():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    headers, raw = make_webhook("amina", cfg, event_id="evt-x", vref=va.iban, amount=EXPECTED)
    headers[cfg.webhook_sig_header] = "deadbeef"           # tamper
    raised = False
    try:
        orch.handle_webhook(headers=headers, raw_body=raw)
    except SignatureError:
        raised = True
    assert raised, "tampered webhook must be rejected"
    # nothing moved
    assert orch.repo.get_intent_by_vaccount(va.id).status is IntentStatus.AWAITING_FUNDS


def test_fx_failure_then_retry_settles_once():
    # FX ramp fails the first attempt; the outbox retries to completion.
    orch, provider, cfg = build_orchestrator("amina", fail_fx_times=1)
    va = _allocate(orch)
    _pay(orch, "amina", cfg, va, EXPECTED)
    orch.process_outbox()                                  # drain retries internally
    intent = orch.repo.get_intent_by_vaccount(va.id)
    assert intent.status is IntentStatus.PAID_OUT
    # exactly one settlement row for the leg (no duplicate from the retry)
    s = orch.repo.get_settlement(intent.id, SettlementLeg.FIAT_TO_RLUSD)
    assert s is not None and s.status is SettlementStatus.CONFIRMED
    assert orch.repo.count_ledger_memo(intent.id, "payout") == 1


def test_double_settlement_blocked_by_constraint():
    # The DB UNIQUE(payment_intent_id, leg) makes a second on-chain leg impossible.
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    intent = orch.repo.get_intent_by_vaccount(va.id)
    s = Settlement(id=new_id("stl"), payment_intent_id=intent.id,
                   leg=SettlementLeg.FIAT_TO_RLUSD, status=SettlementStatus.CONFIRMED,
                   src=Money(Decimal("1"), USD), dst=Money(Decimal("1"), Currency.RLUSD),
                   created_at=now())
    orch.repo.add_settlement(s)
    dup = Settlement(id=new_id("stl"), payment_intent_id=intent.id,
                     leg=SettlementLeg.FIAT_TO_RLUSD, status=SettlementStatus.CONFIRMED,
                     src=Money(Decimal("1"), USD), dst=Money(Decimal("1"), Currency.RLUSD),
                     created_at=now())
    raised = False
    try:
        orch.repo.add_settlement(dup)
    except DuplicateError:
        raised = True
    assert raised, "second settlement for the same (intent, leg) must be rejected"


def test_reprocess_outbox_is_noop():
    orch, provider, cfg = build_orchestrator("amina")
    va = _allocate(orch)
    _pay(orch, "amina", cfg, va, EXPECTED)
    orch.process_outbox()
    intent = orch.repo.get_intent_by_vaccount(va.id)
    # run the whole pipeline again — must not double-pay or change state
    orch.process_outbox()
    assert orch.repo.get_intent_by_vaccount(va.id).status is IntentStatus.PAID_OUT
    assert orch.repo.count_ledger_memo(intent.id, "payout") == 1


# --------------------------------------------------------------------------- #
def _main() -> int:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    failures = 0
    for t in tests:
        try:
            t()
            print(f"  PASS  {t.__name__}")
        except Exception as exc:  # noqa: BLE001
            failures += 1
            print(f"  FAIL  {t.__name__}: {type(exc).__name__}: {exc}")
    print(f"\n{len(tests) - failures}/{len(tests)} passed")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(_main())
