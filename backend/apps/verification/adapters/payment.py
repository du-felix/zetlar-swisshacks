"""
Payment-state adapter — PPD vs PUE and Complemento de Pago settlement.

For non-recourse factoring we only finance a DEFERRED, still-OPEN receivable:
  • PUE (Pago en una sola exhibición) → paid in one exhibition at issuance; there
    is no open deferred balance to factor.
  • PPD (Pago en parcialidades o diferido) with NO Complemento de Pago yet → OPEN,
    financeable.
  • PPD with a Complemento de Pago referencing the UUID → (partially/fully)
    SETTLED; capture pay date, amount and the DoctoRelacionado outstanding balance.

  ⚠️  STUBBED. ``MetodoPago`` (PPD/PUE) is read off the CFDI XML we already hold,
      but detecting a *later* Complemento de Pago requires the issuer's
      authenticated CFDI feed (PAC / fiscal-data aggregator with RFC + CIEC /
      e.firma) — it is NOT in the public ConsultaCFDI endpoint. Endpoint + auth
      are CONFIG. See README.

``StubPaymentAdapter`` echoes the declared method and reports "no complemento".
Construct with ``complemento_found=True`` to simulate settlement.
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal

from .base import CfdiRef, PaymentAdapter, PaymentMethod, PaymentState


class StubPaymentAdapter(PaymentAdapter):
    """Deterministic mock. Defaults to an open PPD receivable."""

    def __init__(
        self,
        *,
        complemento_found: bool = False,
        paid_amount: Decimal | None = None,
        pay_date: date | None = None,
        outstanding_balance: Decimal | None = None,
        force_method: PaymentMethod | None = None,
    ) -> None:
        self._complemento_found = complemento_found
        self._paid_amount = paid_amount
        self._pay_date = pay_date
        self._outstanding_balance = outstanding_balance
        self._force_method = force_method

    def payment_state(
        self, ref: CfdiRef, *, declared_method: PaymentMethod
    ) -> PaymentState:  # noqa: ARG002
        method = self._force_method or declared_method
        return PaymentState(
            method=method,
            complemento_found=self._complemento_found,
            paid_amount=self._paid_amount,
            pay_date=self._pay_date,
            outstanding_balance=self._outstanding_balance,
            source="stub",
        )
