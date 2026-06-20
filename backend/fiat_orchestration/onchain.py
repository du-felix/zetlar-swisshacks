"""The on-chain settlement seam — the layer we ALREADY have.

The vault/RLUSD logic lives in the existing XRPL gateway
(`backend/apps/xrpl_gateway/services.py`). Fiat-orchestration does not re-
implement it; it depends on this typed interface and calls it once fiat is
reconciled. Production wires `XrplVaultGateway` to the real services module;
the stub here lets the framework run offline.

Boundary note: this module signs/submits XRPL transactions (advance, repay).
It does NOT touch fiat — fiat custody and movement stay with the banking
partner via BankingProvider.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Optional, Protocol, runtime_checkable

from .domain import Money


@dataclass(frozen=True, slots=True)
class OnChainRef:
    tx_hash: str
    ledger_index: Optional[int]
    kind: str            # "advance" | "repay"


@runtime_checkable
class OnChainSettlementGateway(Protocol):
    def repay_advance(self, *, invoice_id: str, amount: Money) -> OnChainRef:
        """Repay the vault that fronted the exporter's advance, in RLUSD.

        Called after fiat lands and is converted to RLUSD. Returns the XRPL tx
        reference so it can be recorded against the settlement.
        """
        ...

    def get_advance_outstanding(self, *, invoice_id: str) -> Money:
        """How much of the advance is still owed to the vault for this invoice."""
        ...


class StubVaultGateway:
    """Offline stand-in. Records repayments in memory and returns stub tx refs.

    TODO(on-chain): replace with an adapter over
    `apps.xrpl_gateway.services` — e.g. submit a Payment/EscrowFinish that
    moves RLUSD from the settlement account back to the vault, then poll for
    `validated`. The real `tx_hash` is the XRPL transaction hash.
    """

    def __init__(self) -> None:
        self._repaid: dict[str, Money] = {}

    def repay_advance(self, *, invoice_id: str, amount: Money) -> OnChainRef:
        self._repaid[invoice_id] = amount
        return OnChainRef(
            tx_hash=f"TEST-XRPL-REPAY-{uuid.uuid4().hex[:20].upper()}",
            ledger_index=None,
            kind="repay",
        )

    def get_advance_outstanding(self, *, invoice_id: str) -> Money:
        from .domain import Currency
        if invoice_id in self._repaid:
            return Money(0, Currency.RLUSD)
        # Stub: unknown outstanding; real impl reads vault state on-ledger.
        return Money(0, Currency.RLUSD)
