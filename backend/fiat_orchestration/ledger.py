"""Double-entry ledger engine.

Invariant: within every journal, debits == credits *for each currency*.
Cross-currency FX conversions are modelled as a single journal that balances in
each currency independently, bridged by an FX_POSITION account (the standard way
to keep a multi-currency book balanced). The position's net value is the FX
spread we earn/pay.

This ledger is a MIRROR of value held by the partner (fiat) and on the chain
(RLUSD/MXNB). We do not custody either — these entries are our auditable record
that the fiat side and the on-chain side reconcile.
"""
from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from .db import Repository, new_id
from .domain import (
    Currency,
    LedgerAccount,
    LedgerDirection,
    LedgerEntry,
    Money,
    PaymentIntent,
    SettlementLeg,
)

DEBIT = LedgerDirection.DEBIT
CREDIT = LedgerDirection.CREDIT


class LedgerImbalance(RuntimeError):
    """A journal did not balance within one or more currencies."""


class Ledger:
    def __init__(self, repo: Repository) -> None:
        self.repo = repo

    # -- core post --------------------------------------------------------- #
    def post(self, intent_id: str, memo: str,
             legs: list[tuple[LedgerAccount, LedgerDirection, Money]]) -> str:
        journal_id = new_id("jrn")
        # validate balance per currency
        sums: dict[Currency, Decimal] = defaultdict(lambda: Decimal(0))
        for account, direction, money in legs:
            sums[money.currency] += money.amount if direction is DEBIT else -money.amount
        for currency, net in sums.items():
            if net != 0:
                raise LedgerImbalance(
                    f"journal {memo} unbalanced in {currency.value}: net {net}"
                )
        entries = [
            LedgerEntry(journal_id=journal_id, account=a, direction=d,
                        amount=m.amount, currency=m.currency, intent_id=intent_id, memo=memo)
            for (a, d, m) in legs
        ]
        self.repo.add_ledger_entries(entries)
        return journal_id

    # -- business events --------------------------------------------------- #
    def record_collection(self, intent: PaymentIntent, received: Money) -> str:
        # Fiat lands on the vIBAN at the partner.
        return self.post(intent.id, "collection", [
            (LedgerAccount.PARTNER_FIAT_CLEARING, DEBIT, received),
            (LedgerAccount.EXTERNAL_BUYER, CREDIT, received),
        ])

    def record_fee(self, intent: PaymentIntent, fee: Money) -> str:
        # Recognise our discount/fee, retained as fiat at the partner.
        return self.post(intent.id, "fee", [
            (LedgerAccount.EXTERNAL_BUYER, DEBIT, fee),
            (LedgerAccount.FEES_INCOME, CREDIT, fee),
        ])

    def record_fx(self, intent: PaymentIntent, leg: SettlementLeg,
                  src: Money, dst: Money) -> str:
        src_acct, dst_acct = _fx_accounts(leg)
        return self.post(intent.id, f"fx:{leg.value}", [
            # source currency leaves its account into the FX position
            (LedgerAccount.FX_POSITION, DEBIT, src),
            (src_acct, CREDIT, src),
            # destination currency arrives from the FX position
            (dst_acct, DEBIT, dst),
            (LedgerAccount.FX_POSITION, CREDIT, dst),
        ])

    def record_payout(self, intent: PaymentIntent, paid: Money,
                      from_account: LedgerAccount) -> str:
        return self.post(intent.id, "payout", [
            (LedgerAccount.EXTERNAL_EXPORTER, DEBIT, paid),
            (from_account, CREDIT, paid),
        ])

    def record_suspense(self, intent: PaymentIntent, received: Money) -> str:
        # Exception path: park the mismatched receipt pending manual review.
        return self.post(intent.id, "suspense", [
            (LedgerAccount.PARTNER_FIAT_CLEARING, DEBIT, received),
            (LedgerAccount.SUSPENSE, CREDIT, received),
        ])


def _fx_accounts(leg: SettlementLeg) -> tuple[LedgerAccount, LedgerAccount]:
    if leg is SettlementLeg.FIAT_TO_RLUSD:
        return LedgerAccount.PARTNER_FIAT_CLEARING, LedgerAccount.ONCHAIN_RLUSD
    if leg is SettlementLeg.RLUSD_TO_MXNB:
        return LedgerAccount.ONCHAIN_RLUSD, LedgerAccount.ONCHAIN_MXNB
    raise LedgerImbalance(f"unknown leg {leg}")
