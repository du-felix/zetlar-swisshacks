"""
Pre-baked adapter bundles for the demo — each tells one story beat with a
deterministic, realistic SAT/RUG/payment response. Used by ``seed_underwriting_demo``
so the dashboard shows the gate actually *deciding*, not rubber-stamping.

    from apps.verification.adapters.scenarios import scenario_adapters
    underwrite_invoice(invoice, adapters=scenario_adapters("rug_pledge"))

Returns a dict of {sat, rug, payment} adapters (registry is left to the real
DjangoRegistryAdapter so the structural double-finance gate is exercised for real).
"""
from __future__ import annotations

from decimal import Decimal

from .payment import StubPaymentAdapter
from .rug import StubRugAdapter
from .sat import StubSatAdapter

SCENARIOS = ("clean", "efos", "cancelled", "rug_pledge", "settled")


def scenario_adapters(name: str) -> dict:
    if name == "clean":
        return {
            "sat": StubSatAdapter(estado="Vigente"),
            "rug": StubRugAdapter(pledged=False),
            "payment": StubPaymentAdapter(complemento_found=False),
        }
    if name == "efos":
        return {
            "sat": StubSatAdapter(estado="Vigente", efos_flagged=True),
            "rug": StubRugAdapter(pledged=False),
            "payment": StubPaymentAdapter(),
        }
    if name == "cancelled":
        return {
            "sat": StubSatAdapter(estado="Cancelado",
                                  estatus_cancelacion="Cancelado con aceptación"),
            "rug": StubRugAdapter(pledged=False),
            "payment": StubPaymentAdapter(),
        }
    if name == "rug_pledge":
        return {
            "sat": StubSatAdapter(estado="Vigente"),
            "rug": StubRugAdapter(pledged=True, holder="Banco Azteca",
                                  garantia_folio="RUG-2026-014872"),
            "payment": StubPaymentAdapter(),
        }
    if name == "settled":
        from datetime import date

        return {
            "sat": StubSatAdapter(estado="Vigente"),
            "rug": StubRugAdapter(pledged=False),
            "payment": StubPaymentAdapter(
                complemento_found=True,
                paid_amount=Decimal("100000.00"),
                pay_date=date(2026, 6, 1),
                outstanding_balance=Decimal("0.00"),
            ),
        }
    raise ValueError(f"Unknown scenario '{name}'. Choose from {SCENARIOS}.")
