"""
Fund operations: capitalise the tranches and run the origination engine.

All XRPL calls go through apps.xrpl_gateway.services (the only ledger boundary).
This module orchestrates those primitives into the structured-product flows and
records business state. Live capital is always read back from the ledger:
  * senior capital = XLS-65 vault total assets
  * junior capital = JUNIOR MPT tokens outstanding (1 token == 1 USD of cover)
"""
from __future__ import annotations

import json
from decimal import Decimal

from django.conf import settings
from django.db import transaction

from apps.xrpl_gateway import services as xrpl
from apps.xrpl_gateway.models import Lender, LendingPool, XrplWallet

from . import engine
from .models import EngineRun, JuniorLender, StructuredPool

_C = Decimal("0.01")


class FundError(Exception):
    """A fund on-chain operation did not validate / settle successfully."""


def _usd() -> str:
    return settings.XRPL_STABLECOIN_CURRENCY


def _wallet(label: str) -> XrplWallet:
    return XrplWallet.objects.get(label=label)


def live_capital(pool: StructuredPool) -> tuple[Decimal, Decimal, dict]:
    """(senior_capital, junior_capital, raw) read from the ledger."""
    lp = pool.lending_pool
    vault = xrpl.vault_info(lp.vault_id) or {}
    senior = Decimal(str(vault.get("assets_total") or "0"))

    junior = Decimal("0")
    issuance = None
    if pool.junior_issuance_id and pool.junior_issuer_address:
        issuance = xrpl.mpt_issuance_info(pool.junior_issuer_address, pool.junior_issuance_id)
        if issuance:
            junior = Decimal(str(issuance.get("outstanding") or "0"))
    if junior <= 0:  # fallback to recorded commitments before first ledger read
        junior = sum((jl.committed for jl in pool.junior_lenders.all()), Decimal("0"))

    broker = xrpl.loan_broker_info(lp.loan_broker_id) or {}
    return senior, junior, {"vault": vault, "broker": broker, "junior_issuance": issuance}


def senior_deposit(pool: StructuredPool, name: str, amount: Decimal) -> dict:
    """
    Add a SENIOR investor, custodial / fiat-only: the investor sends fiat; the
    issuer mints RLUSD to the CUSTODIAN (fiat→RLUSD) and the custodian makes the
    omnibus XLS-65 vault deposit. The investor never holds a wallet — only an
    off-chain Lender row records their committed capital.
    """
    lp = pool.lending_pool
    issuer = _wallet("issuer")
    custodian = _wallet("custodian")
    usd = _usd()
    amt = str(Decimal(amount).quantize(_C))

    xrpl.set_trust_line(custodian.seed, usd, issuer.address)        # idempotent
    xrpl.send_iou(issuer.seed, custodian.address, usd, issuer.address, amt)  # fiat→RLUSD
    dep = xrpl.vault_deposit(custodian.seed, lp.vault_id, usd, issuer.address, amt)
    if not dep.validated or dep.engine_result != "tesSUCCESS":
        raise FundError(f"Vault deposit not settled: {dep.engine_result}")

    lender = Lender.objects.create(name=name, address=custodian.address, deposited=Decimal(amt))
    return {"tranche": "senior", "lender_id": lender.id, "custodian_address": custodian.address,
            "deposited": amt, "tx_hash": dep.tx_hash, "engine_result": dep.engine_result}


def junior_deposit(pool: StructuredPool, name: str, amount: Decimal) -> dict:
    """
    Add a JUNIOR (first-loss / equity) investor, custodial / fiat-only:
      1. issuer mints RLUSD to the CUSTODIAN (fiat→RLUSD),
      2. custodian routes it to the broker, which posts it as XLS-66 first-loss COVER,
      3. the broker mints JUNIOR MPT (1 token == 1 USD) to the CUSTODIAN.
    The investor never holds a wallet — a JuniorLender row records their claim.
    """
    lp = pool.lending_pool
    issuer = _wallet("issuer")
    broker = _wallet("broker")
    custodian = _wallet("custodian")
    usd = _usd()
    amt = Decimal(amount).quantize(_C)
    amt_s = str(amt)

    xrpl.set_trust_line(custodian.seed, usd, issuer.address)        # idempotent
    xrpl.send_iou(issuer.seed, custodian.address, usd, issuer.address, amt_s)  # fiat→RLUSD
    xrpl.send_iou(custodian.seed, broker.address, usd, issuer.address, amt_s)  # → broker
    cover = xrpl.loan_broker_cover_deposit(broker.seed, lp.loan_broker_id, usd, issuer.address, amt_s)
    if not cover.validated or cover.engine_result != "tesSUCCESS":
        raise FundError(f"Cover deposit not settled: {cover.engine_result}")

    tokens = int(amt)  # 1 token == 1 USD of cover
    mint_hash = ""
    if pool.junior_issuance_id:
        xrpl.authorize_mpt(custodian.seed, pool.junior_issuance_id)   # custodian opts in (idempotent)
        mint = xrpl.send_mpt(broker.seed, custodian.address, pool.junior_issuance_id, tokens)
        mint_hash = mint.tx_hash

    jl = JuniorLender.objects.create(
        pool=pool, name=name, address=custodian.address, committed=amt,
        junior_tokens=Decimal(tokens), cover_tx_hash=cover.tx_hash, mint_tx_hash=mint_hash,
    )
    return {"tranche": "junior", "junior_lender_id": jl.id, "custodian_address": custodian.address,
            "committed": amt_s, "junior_tokens": tokens, "cover_tx_hash": cover.tx_hash,
            "mint_tx_hash": mint_hash, "engine_result": cover.engine_result}


def senior_redeem(pool: StructuredPool, lender: Lender, amount: Decimal) -> dict:
    """
    Redeem senior capital, custodial / fiat-only: the custodian withdraws from the
    XLS-65 vault and returns the RLUSD to the issuer (RLUSD→fiat). The investor's
    off-chain Lender row is decremented. Raises ValueError on a bad amount.
    """
    issuer = _wallet("issuer")
    custodian = _wallet("custodian")
    usd = _usd()
    amt = Decimal(amount).quantize(_C)
    if amt <= 0:
        raise ValueError("amount must be positive")
    with transaction.atomic():
        locked = Lender.objects.select_for_update().get(id=lender.id)
        if amt > locked.deposited:
            raise ValueError("amount exceeds the investor's senior balance")
        wd = xrpl.vault_withdraw(custodian.seed, pool.lending_pool.vault_id, usd, issuer.address, str(amt))
        if not wd.validated or wd.engine_result != "tesSUCCESS":
            raise FundError(f"Vault withdraw not settled: {wd.engine_result}")
        xrpl.send_iou(custodian.seed, issuer.address, usd, issuer.address, str(amt))  # RLUSD→fiat (best-effort)
        locked.deposited = (locked.deposited - amt).quantize(_C)
        locked.save(update_fields=["deposited"])
    return {"tranche": "senior", "lender_id": locked.id, "redeemed": str(amt),
            "remaining": str(locked.deposited), "tx_hash": wd.tx_hash}


def run_engine(pool: StructuredPool, onchain_advances: int = 2, advance_principal: Decimal | None = None,
               label: str = "") -> EngineRun:
    """
    Run the origination engine for one batch: originate `onchain_advances` real
    advances on-chain against the pool (proof the rail works + utilisation rises),
    then project and persist the diversified book's cycle economics + tail risk.

    The on-chain advances are deliberately small so repeated runs don't blow the
    cover ratio — when they eventually would, XLS-66 rejects the loan, which *is*
    the leverage cap enforced on-ledger.
    """
    lp = pool.lending_pool
    broker = _wallet("broker")
    borrower = _wallet("exporter")  # KYC-verified, trusts USD
    usd = _usd()

    vault = xrpl.vault_info(lp.vault_id) or {}
    available = Decimal(str(vault.get("assets_available") or "0"))
    per = advance_principal or (pool.avg_invoice_face * pool.advance_rate / Decimal("20"))
    per = Decimal(per).quantize(_C)

    loans: list[dict] = []
    originated = Decimal("0")
    ref = _hex(json.dumps({"p": "float-yield", "k": "engine"}))
    for i in range(max(0, onchain_advances)):
        if per > available - originated:
            break  # not enough free liquidity — stop cleanly
        try:
            loan = xrpl.create_loan(broker.seed, borrower.seed, lp.loan_broker_id, per, data=ref)
        except Exception:
            break  # cover ratio / debt cap reached → leverage cap held on-chain
        if not loan.validated or loan.engine_result != "tesSUCCESS":
            break
        loans.append({"loan_id": loan.created_id, "tx_hash": loan.tx_hash,
                      "principal": str(per), "borrower": borrower.address})
        originated += per

    senior, junior, _raw = live_capital(pool)
    econ = engine.compute_economics(pool, senior, junior)
    tail = engine.monte_carlo_tail(pool, senior, junior)

    return EngineRun.objects.create(
        pool=pool, label=label or "engine batch",
        onchain_advances=len(loans), onchain_principal=originated, onchain_loans=loans,
        senior_capital=econ["senior_capital"], junior_capital=econ["junior_capital"],
        book_size=econ["book_size"], leverage=econ["leverage"], cover_ratio=econ["cover_ratio"],
        gross_income=econ["gross_income"], mgmt_fee=econ["mgmt_fee"], expected_loss=econ["expected_loss"],
        senior_coupon=econ["senior_coupon"], junior_residual=econ["junior_residual"],
        senior_apr=econ["senior_apr"], junior_apr=econ["junior_apr"], junior_apy=econ["junior_apy"],
        junior_var95=tail["junior_var95"], junior_cvar95=tail["junior_cvar95"],
        junior_wipeout_prob=tail["junior_wipeout_prob"], senior_impair_prob=tail["senior_impair_prob"],
        carry_positive=econ["carry_positive"],
    )


def _hex(text: str) -> str:
    return text.encode("utf-8").hex()[:512]
