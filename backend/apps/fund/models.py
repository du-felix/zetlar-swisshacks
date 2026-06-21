"""
The structured product layer: a tranched, evergreen receivables fund deployed on
top of the on-chain DeFi stack (XLS-65 vault + XLS-66 broker + AMM).

Where the money sits on-chain:
  * SENIOR tranche  = the XLS-65 vault depositors. They hold the vault share MPT.
                      Capped, protected coupon. Modelled by the existing
                      xrpl_gateway.Lender rows (every vault depositor is senior).
  * JUNIOR tranche  = first-loss equity. Their USD is the XLS-66 broker COVER;
                      their claim is a dedicated JUNIOR MPT (XLS-33). Levered,
                      asymmetric residual. Modelled by JuniorLender rows.
  * Exporter        = first loss on each single invoice via the advance-rate
                      holdback (lives on Invoice.advance_rate / holdback_amount).

The knobs Zetlar controls (LTV/leverage, senior coupon, pricing spread, advance
rate, concentration caps, default/recovery assumptions) live on StructuredPool.
The economics + tail risk derived from them are in engine.py — a faithful port of
the simulation/ Monte-Carlo (positive-carry guard, CVaR-not-VaR, correlation kills).
"""
from __future__ import annotations

from decimal import Decimal

from django.db import models


class StructuredPool(models.Model):
    """One tranched fund on top of one deployed LendingPool (latest = active)."""

    lending_pool = models.OneToOneField(
        "xrpl_gateway.LendingPool", on_delete=models.CASCADE, related_name="structured"
    )
    name = models.CharField(max_length=80, default="Zetlar Yield")

    # The junior tranche token (XLS-33 MPT), issued by the fund manager (broker).
    junior_issuance_id = models.CharField(max_length=80, blank=True)
    junior_issuer_address = models.CharField(max_length=64, blank=True)

    # --- The knobs (set by Zetlar; priced into the structure) ------------------
    target_leverage = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal("5.00"))
    senior_coupon_apr = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0.10"))
    gross_spread_apr = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0.18"))
    mgmt_fee_apr = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0.02"))
    advance_rate = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.90"))

    # --- Credit assumptions (from underwriting / the risk engine) -------------
    base_default_prob = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0.01"))
    recovery_rate = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.20"))
    correlation = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.05"))
    stress_default_mult = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal("8.00"))

    # --- Diversification rules (correlation is the silent killer) -------------
    max_buyer_concentration = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.15"))

    # --- Book shape -----------------------------------------------------------
    cycle_days = models.IntegerField(default=60)              # invoice tenor
    # Smaller average ticket = more independent names in the book = real
    # diversification (the whole point of "many invoices, every day").
    avg_invoice_face = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("10000"))

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:  # pragma: no cover - admin convenience
        return f"{self.name} ({self.target_leverage}x)"

    @classmethod
    def current(cls) -> "StructuredPool | None":
        return cls.objects.order_by("-created_at").first()


class JuniorLender(models.Model):
    """A first-loss / equity investor. Their USD is the broker cover; their claim
    is JUNIOR MPT (1 token = 1 USD committed)."""

    pool = models.ForeignKey(StructuredPool, on_delete=models.CASCADE, related_name="junior_lenders")
    name = models.CharField(max_length=120)
    address = models.CharField(max_length=64)
    committed = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    junior_tokens = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    cover_tx_hash = models.CharField(max_length=80, blank=True)
    mint_tx_hash = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class EngineRun(models.Model):
    """
    One run of the origination engine — a 'batch' / 'day' of trading. Records the
    real on-chain advances originated (proof) plus the projected cycle economics
    and tail risk of the diversified book at the pool's leverage (the science).
    """

    pool = models.ForeignKey(StructuredPool, on_delete=models.CASCADE, related_name="runs")
    label = models.CharField(max_length=120, blank=True)

    # On-chain footprint of this run.
    onchain_advances = models.IntegerField(default=0)
    onchain_principal = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    onchain_loans = models.JSONField(default=list)  # [{loan_id, tx_hash, principal, borrower}]

    # Capital structure at run time.
    senior_capital = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    junior_capital = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    book_size = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    leverage = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0"))
    cover_ratio = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0"))

    # Projected one-cycle waterfall.
    gross_income = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    mgmt_fee = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    expected_loss = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    senior_coupon = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))
    junior_residual = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("0"))

    # Annualised tranche returns.
    senior_apr = models.DecimalField(max_digits=8, decimal_places=4, default=Decimal("0"))
    junior_apr = models.DecimalField(max_digits=8, decimal_places=4, default=Decimal("0"))
    junior_apy = models.DecimalField(max_digits=8, decimal_places=4, default=Decimal("0"))

    # Tail risk (the honesty layer — from the Monte-Carlo).
    junior_var95 = models.DecimalField(max_digits=8, decimal_places=4, default=Decimal("0"))
    junior_cvar95 = models.DecimalField(max_digits=8, decimal_places=4, default=Decimal("0"))
    junior_wipeout_prob = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0"))
    senior_impair_prob = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0"))
    carry_positive = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
