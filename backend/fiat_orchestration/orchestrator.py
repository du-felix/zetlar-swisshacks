"""FiatOrchestrator — the core service.

Ties the partner adapter, reconciliation, ledger, outbox, and the on-chain seam
into the end-to-end flow:

    allocate vIBAN -> (buyer pays) -> webhook -> reconcile -> SETTLE -> PAYOUT

The orchestrator imports neither AMINA nor BaaS directly — only the
`BankingProvider` and `OnChainSettlementGateway` interfaces — so partners swap
by construction, not by edit.

What we do NOT do: hold fiat, issue IBANs, run KYC/KYB. Those are the licensed
partner's. We orchestrate, reconcile, and keep the auditable ledger.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Mapping, Optional

from .config import OrchestrationConfig
from .db import Database, DuplicateError, Repository, new_id, now
from .domain import (
    Currency,
    IntentStatus,
    LedgerAccount,
    Money,
    OutboxAction,
    OutboxRecord,
    PaymentIntent,
    Settlement,
    SettlementLeg,
    SettlementStatus,
    VAccountStatus,
    VirtualAccount,
    WebhookEvent,
    assert_transition,
)
from .ledger import Ledger
from .onchain import OnChainSettlementGateway
from .outbox import OutboxProcessor
from .providers.base import (
    BankingProvider,
    FxError,
    FxRequest,
    PayoutRequest,
    SignatureError,
)
from .reconciliation import Reconciler, ReconStatus


@dataclass
class WebhookResult:
    accepted: bool
    status: str                 # "settling" | "exception" | "duplicate" | "unmatched" | "stale"
    intent_id: Optional[str]
    detail: str = ""


class FiatOrchestrator:
    def __init__(self, db: Database, provider: BankingProvider,
                 onchain: OnChainSettlementGateway, config: OrchestrationConfig) -> None:
        self.db = db
        self.repo = Repository(db)
        self.provider = provider
        self.onchain = onchain
        self.config = config
        self.ledger = Ledger(self.repo)
        self.recon = Reconciler(config)
        self.outbox = OutboxProcessor(self.repo, config)

    # ------------------------------------------------------------------ #
    #  1. ALLOCATE
    # ------------------------------------------------------------------ #
    def on_invoice_approved(self, *, invoice_id: str, exporter_id: str,
                            expected: Money, payout_currency: Currency,
                            fee_bps: int = 300, due_date: Optional[datetime] = None) -> VirtualAccount:
        """Request a dedicated vIBAN for an approved invoice and arm collection."""
        alloc = self.provider.allocate_viban(
            invoice_id=invoice_id, exporter_id=exporter_id, currency=expected.currency)

        va = VirtualAccount(
            id=new_id("va"), invoice_id=invoice_id, exporter_id=exporter_id,
            provider=self.provider.name, currency=expected.currency,
            status=VAccountStatus.REQUESTED, created_at=now())
        with self.db.transaction():
            self.repo.add_vaccount(va)                 # UNIQUE(invoice_id) -> 1:1
            self.repo.record_event("virtual_account", va.id, None, va.status.value,
                                   f"requested for invoice {invoice_id}")
            assert_transition(va.status, VAccountStatus.ALLOCATED)
            va.status = VAccountStatus.ALLOCATED
            va.iban = alloc.iban
            va.provider_account_ref = alloc.provider_account_ref
            self.repo.update_vaccount(va)
            self.repo.record_event("virtual_account", va.id, "REQUESTED", "ALLOCATED",
                                   f"iban={alloc.iban}")

            intent = PaymentIntent(
                id=new_id("pi"), invoice_id=invoice_id, virtual_account_id=va.id,
                expected=expected, payout_currency=payout_currency,
                status=IntentStatus.AWAITING_FUNDS, fee_bps=fee_bps, due_date=due_date,
                created_at=now())
            self.repo.add_intent(intent)
            self.repo.record_event("payment_intent", intent.id, None,
                                   intent.status.value, f"expecting {expected}")
        return va

    # ------------------------------------------------------------------ #
    #  3. WEBHOOK  (verify -> idempotency -> reconcile)
    # ------------------------------------------------------------------ #
    def handle_webhook(self, *, headers: Mapping[str, str], raw_body: bytes,
                       received_at: Optional[datetime] = None) -> WebhookResult:
        # Signature check happens before any DB write; SignatureError propagates
        # so the HTTP layer can return 401 and we never touch state.
        parsed = self.provider.verify_and_parse_webhook(headers=headers, raw_body=raw_body)
        received_at = received_at or now()

        with self.db.transaction():
            event = WebhookEvent(
                id=new_id("wh"), provider=self.provider.name,
                provider_event_id=parsed.provider_event_id,
                virtual_account_ref=parsed.virtual_account_ref, amount=parsed.amount,
                signature_ok=True, payload=parsed.raw, received_at=received_at)
            try:
                self.repo.insert_webhook_event(event)
            except DuplicateError:
                # Re-delivered webhook: idempotent no-op.
                return WebhookResult(True, "duplicate", None,
                                     f"event {parsed.provider_event_id} already processed")

            va = self.repo.get_vaccount_by_provider_ref(parsed.virtual_account_ref)
            if va is None:
                self.repo.record_event("webhook", event.id, None, "UNMATCHED",
                                       f"no vIBAN for {parsed.virtual_account_ref}")
                return WebhookResult(False, "unmatched", None,
                                     "no virtual account matches the credited reference")

            intent = self.repo.get_intent_by_vaccount(va.id)
            if intent is None or intent.status is not IntentStatus.AWAITING_FUNDS:
                self.repo.record_event("payment_intent", intent.id if intent else va.id,
                                       intent.status.value if intent else None, "STALE",
                                       "funds received but intent not awaiting funds")
                return WebhookResult(False, "stale", intent.id if intent else None,
                                     "intent is not awaiting funds")

            assert_transition(intent.status, IntentStatus.FUNDS_RECEIVED)
            intent.status = IntentStatus.FUNDS_RECEIVED
            self.repo.update_intent_status(intent)
            self.repo.record_event("payment_intent", intent.id, "AWAITING_FUNDS",
                                   "FUNDS_RECEIVED", f"received {parsed.amount}")

            outcome = self.recon.reconcile(intent, parsed.amount, received_at)

            if not outcome.settleable:
                self.ledger.record_suspense(intent, parsed.amount)
                assert_transition(intent.status, IntentStatus.EXCEPTION)
                intent.status = IntentStatus.EXCEPTION
                self.repo.update_intent_status(intent)
                self.repo.record_event("payment_intent", intent.id, "FUNDS_RECEIVED",
                                       "EXCEPTION", f"{outcome.status.value}: {outcome.reason}")
                self.repo.mark_webhook_processed(event.id)
                return WebhookResult(True, "exception", intent.id,
                                     f"{outcome.status.value}: {outcome.reason}")

            # MATCHED / LATE -> reconcile, recognise fee, enqueue settlement
            fee_amt = (parsed.amount.amount * Decimal(intent.fee_bps) / Decimal(10000)
                       ).quantize(Decimal("0.01"))
            net = parsed.amount.amount - fee_amt
            self.ledger.record_collection(intent, parsed.amount)
            if fee_amt > 0:
                self.ledger.record_fee(intent, Money(fee_amt, parsed.amount.currency))

            assert_transition(intent.status, IntentStatus.RECONCILED)
            intent.status = IntentStatus.RECONCILED
            self.repo.update_intent_status(intent)
            self.repo.record_event("payment_intent", intent.id, "FUNDS_RECEIVED",
                                   "RECONCILED", f"{outcome.status.value}; net {net}")

            self.outbox.enqueue(
                intent.id, OutboxAction.SETTLE, dedupe_key=f"settle:{intent.id}",
                payload=json.dumps({"net": str(net), "currency": parsed.amount.currency.value}))
            self.repo.mark_webhook_processed(event.id)
            return WebhookResult(True, "settling", intent.id, outcome.status.value)

    # ------------------------------------------------------------------ #
    #  4 + 5. SETTLE / PAYOUT  (driven by the outbox)
    # ------------------------------------------------------------------ #
    def process_outbox(self) -> None:
        self.outbox.drain({
            OutboxAction.SETTLE: self._handle_settle,
            OutboxAction.PAYOUT: self._handle_payout,
        })

    def _settle_leg(self, intent: PaymentIntent, leg: SettlementLeg,
                    src: Money, dst_currency: Currency) -> tuple[Settlement, bool]:
        """Idempotently run one on-chain conversion leg. Returns (settlement, just_confirmed)."""
        existing = self.repo.get_settlement(intent.id, leg)
        if existing and existing.status is SettlementStatus.CONFIRMED:
            return existing, False  # already done — do not call the provider again

        if existing is None:
            s = Settlement(id=new_id("stl"), payment_intent_id=intent.id, leg=leg,
                           status=SettlementStatus.PENDING, src=src,
                           dst=Money(0, dst_currency), created_at=now())
            self.repo.add_settlement(s)                # UNIQUE(intent, leg) backstop
        else:
            s = existing                               # PENDING/FAILED -> retry

        assert_transition(s.status, SettlementStatus.SUBMITTED)
        s.status = SettlementStatus.SUBMITTED
        self.repo.update_settlement(s)
        try:
            fx = self.provider.initiate_fx_conversion(
                request=FxRequest(intent_id=intent.id, leg=leg, src=src, dst_currency=dst_currency))
        except FxError:
            s.attempts += 1
            assert_transition(s.status, SettlementStatus.FAILED)
            s.status = SettlementStatus.FAILED
            self.repo.update_settlement(s)
            raise                                      # outbox will retry
        s.attempts += 1
        s.provider_ref = fx.provider_ref
        s.onchain_tx = fx.onchain_tx
        s.dst = fx.dst
        assert_transition(s.status, SettlementStatus.CONFIRMED)
        s.status = SettlementStatus.CONFIRMED
        self.repo.update_settlement(s)
        return s, True

    def _handle_settle(self, record: OutboxRecord) -> None:
        with self.db.transaction():
            intent = self.repo.get_intent(record.intent_id)
            assert intent is not None
            payload = json.loads(record.payload)
            net = Money(Decimal(payload["net"]), Currency(payload["currency"]))

            if intent.status is IntentStatus.RECONCILED:
                assert_transition(intent.status, IntentStatus.SETTLING)
                intent.status = IntentStatus.SETTLING
                self.repo.update_intent_status(intent)
                self.repo.record_event("payment_intent", intent.id, "RECONCILED", "SETTLING", "")
            elif intent.status is not IntentStatus.SETTLING:
                return  # nothing to do (already past settling)

            # Leg 1: fiat -> RLUSD, then repay the vault advance on-chain.
            s1, just1 = self._settle_leg(intent, SettlementLeg.FIAT_TO_RLUSD, net, Currency.RLUSD)
            if just1:
                self.ledger.record_fx(intent, SettlementLeg.FIAT_TO_RLUSD, net, s1.dst)
                ref = self.onchain.repay_advance(invoice_id=intent.invoice_id, amount=s1.dst)
                self.repo.record_event("settlement", s1.id, "SUBMITTED", "CONFIRMED",
                                       f"fiat->RLUSD {s1.dst}; vault repaid tx={ref.tx_hash}")

            # Leg 2 (peso payout only): RLUSD -> MXNB.
            if intent.payout_currency is Currency.MXN:
                rlusd = Money(net.amount, Currency.RLUSD)
                s2, just2 = self._settle_leg(intent, SettlementLeg.RLUSD_TO_MXNB, rlusd, Currency.MXNB)
                if just2:
                    self.ledger.record_fx(intent, SettlementLeg.RLUSD_TO_MXNB, rlusd, s2.dst)
                payout_amt = s2.dst
                from_account = LedgerAccount.ONCHAIN_MXNB
                rail = "SPEI"
            else:
                payout_amt = Money(net.amount, Currency.RLUSD)
                from_account = LedgerAccount.ONCHAIN_RLUSD
                rail = "WIRE"

            if intent.status is IntentStatus.SETTLING:
                assert_transition(intent.status, IntentStatus.SETTLED)
                intent.status = IntentStatus.SETTLED
                self.repo.update_intent_status(intent)
                self.repo.record_event("payment_intent", intent.id, "SETTLING", "SETTLED", "")

            self.outbox.enqueue(
                intent.id, OutboxAction.PAYOUT, dedupe_key=f"payout:{intent.id}",
                payload=json.dumps({"amount": str(payout_amt.amount),
                                    "currency": payout_amt.currency.value,
                                    "rail": rail, "from": from_account.value}))

    def _handle_payout(self, record: OutboxRecord) -> None:
        with self.db.transaction():
            intent = self.repo.get_intent(record.intent_id)
            assert intent is not None
            # Idempotency: if we already posted a payout for this intent, stop.
            if self.repo.count_ledger_memo(intent.id, "payout") > 0:
                return
            payload = json.loads(record.payload)
            amount = Money(Decimal(payload["amount"]), Currency(payload["currency"]))
            from_account = LedgerAccount(payload["from"])
            va = self.repo.get_vaccount(intent.virtual_account_id)
            assert va is not None

            if intent.status is IntentStatus.SETTLED:
                assert_transition(intent.status, IntentStatus.PAYING_OUT)
                intent.status = IntentStatus.PAYING_OUT
                self.repo.update_intent_status(intent)
                self.repo.record_event("payment_intent", intent.id, "SETTLED", "PAYING_OUT", "")
            elif intent.status is not IntentStatus.PAYING_OUT:
                return

            result = self.provider.payout(request=PayoutRequest(
                intent_id=intent.id, exporter_id=va.exporter_id, amount=amount, rail=payload["rail"]))
            self.ledger.record_payout(intent, amount, from_account)

            assert_transition(intent.status, IntentStatus.PAID_OUT)
            intent.status = IntentStatus.PAID_OUT
            self.repo.update_intent_status(intent)
            self.repo.record_event("payment_intent", intent.id, "PAYING_OUT", "PAID_OUT",
                                   f"paid {amount} via {payload['rail']} ref={result.provider_payout_ref}")

            assert_transition(va.status, VAccountStatus.CLOSED)
            va.status = VAccountStatus.CLOSED
            self.repo.update_vaccount(va)
            self.repo.record_event("virtual_account", va.id, "ALLOCATED", "CLOSED",
                                   "lifecycle complete")

    # ------------------------------------------------------------------ #
    #  Manual review hook
    # ------------------------------------------------------------------ #
    def resolve_exception(self, intent_id: str, *, action: str, note: str = "") -> None:
        """Operator action on an EXCEPTION intent.

        action="settle_collected" -> accept the funds actually received and push
        the intent back to RECONCILED (a refund of any excess / chase of any
        shortfall is a separate ops workflow). action="abandon" -> leave parked.
        TODO: wire to an ops console + four-eyes approval before this can fire.
        """
        intent = self.repo.get_intent(intent_id)
        if intent is None or intent.status is not IntentStatus.EXCEPTION:
            raise ValueError("intent is not in EXCEPTION")
        if action != "settle_collected":
            self.repo.record_event("payment_intent", intent.id, "EXCEPTION", "EXCEPTION",
                                   f"manual review: {action} {note}")
            return
        with self.db.transaction():
            assert_transition(intent.status, IntentStatus.RECONCILED)
            intent.status = IntentStatus.RECONCILED
            self.repo.update_intent_status(intent)
            self.repo.record_event("payment_intent", intent.id, "EXCEPTION", "RECONCILED",
                                   f"manual resolution: {note}")
            # NOTE: financial unwind of SUSPENSE -> clearing is intentionally left
            # to the ops workflow; we only re-arm the lifecycle here.
