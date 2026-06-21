"""
The autonomous financing agent — it executes zetlar's UNDERWRITING rules, not
blind arbitrage.

For every DRAFT invoice the agent:

  1. underwrites it (the risk engine) and acts only on an APPROVE,
  2. checks institutional guardrails — on-chain KYC (compliance), pool liquidity,
     per-invoice + per-cycle spending limits,
  3. matches it to the cheapest COMPLIANT capital and funds it ONLY if the
     risk-adjusted return clears the cost of capital — so it never buys cheap
     paper that's cheap because it's bad,
  4. originates the advance through the same on-chain path a human click uses.

Every consideration is written to :class:`AgentDecision` with a plain-English
rationale and, when it acts, the on-chain tx hashes. Nothing here is silent.
"""
from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from apps.invoices import financing
from apps.invoices.models import Invoice
from apps.verification.pipeline import underwrite_invoice
from apps.xrpl_gateway import services as xrpl_services
from apps.xrpl_gateway.models import LendingPool, XrplWallet

from .models import AgentDecision, AgentPolicy

ZERO = Decimal("0")


def _annualized_pd(pd: Decimal, term_days: int) -> Decimal:
    """Scale a per-deal default probability to an annual rate for spread maths."""
    term = max(term_days, 1)
    return (pd * Decimal(365) / Decimal(term)).quantize(Decimal("0.0001"))


def _band(score: Decimal) -> str:
    """A–F band from a 0–100 score (for the decision audit log)."""
    s = float(score)
    for cut, letter in ((85, "A"), (75, "B"), (65, "C"), (55, "D"), (45, "E")):
        if s >= cut:
            return letter
    return "F"


class _Underwriting:
    """
    Adapter over the rich underwriting pipeline (verification → decisioning), so
    the agent funds on the SAME buyer-anchored PD/LGD/EAD model an operator
    inspects on the invoice page — not the legacy flat scorecard. Exposes just
    the fields the guardrails need, derived from the pipeline's persisted result.
    """

    def __init__(self, invoice: Invoice) -> None:
        uw = underwrite_invoice(invoice, sync_advance_rate=True)
        invoice.refresh_from_db()
        bd = uw.get("breakdown") or {}
        econ = bd.get("economics") or {}
        el = bd.get("expected_loss") or {}

        self.decision = uw.get("decision") or "DECLINE"
        self.score = Decimal(str(uw.get("score") or 0))
        _pd = bd.get("pd")
        if _pd is None:
            _pd = el.get("pd")
        self.pd = Decimal(str(_pd or 0))
        self.band = bd.get("band") or _band(self.score)
        self.term_days = int(econ.get("term_days") or 60)
        self.requires_insurance = bool(uw.get("requires_insurance"))
        self.priced_spread = uw.get("priced_spread")
        self.expected_loss_usd = uw.get("expected_loss")
        self.reasons = uw.get("reasons") or []

        # Gross fee yield, annualised (discount fee / capital deployed / term),
        # so the agent's existing spread hurdle stays meaningful and its policy
        # knobs (pool_cost_apr, recovery_rate) still bite.
        adv = Decimal(str(econ.get("advance") or 0))
        fee = Decimal(str(econ.get("discount_fee") or 0))
        yf = Decimal(str(self.term_days)) / Decimal("365")
        self.implied_apr = (fee / adv / yf) if adv > 0 and yf > 0 else None

        # Hard gates that failed. decisioning stores breakdown["gates"] as
        # {name: bool}; a verification block surfaces as blocked_at.
        gates = bd.get("gates") or {}
        self.gates_failed = [k for k, v in gates.items() if v is False]
        if not self.gates_failed and bd.get("blocked_at") == "verification":
            self.gates_failed = ["verification"]


def _record(invoice, action, rule, rationale, *, inputs=None, amount=None,
            tx_hash="", loan_id="", mpt_issuance_id="", trigger="loop") -> AgentDecision:
    return AgentDecision.objects.create(
        invoice=invoice,
        invoice_reference=getattr(invoice, "reference", ""),
        action=action,
        rule=rule,
        rationale=rationale,
        inputs=inputs or {},
        amount=amount,
        tx_hash=tx_hash,
        loan_id=loan_id,
        mpt_issuance_id=mpt_issuance_id,
        trigger=trigger,
    )


def evaluate_invoice(invoice: Invoice, policy: AgentPolicy, pool: LendingPool, *,
                     available: Decimal, cycle_remaining: Decimal, trigger: str) -> AgentDecision:
    """
    Decide and (if eligible) execute financing for ONE invoice. Returns the
    AgentDecision recorded. Pure-ish: all side effects are the on-chain financing
    call plus the single decision row.
    """
    # 1. Underwrite through the rich pipeline (sync_advance_rate) so the financed
    #    principal uses the risk-priced advance rate — and so the agent acts on the
    #    exact buyer-anchored model an operator sees on the invoice page.
    uw = _Underwriting(invoice)
    invoice.refresh_from_db()

    score = uw.score
    pd = uw.pd
    advance_rate = Decimal(str(invoice.advance_rate))
    principal = (invoice.amount * advance_rate).quantize(Decimal("0.01"))
    implied_apr = uw.implied_apr
    term_days = uw.term_days

    inputs = {
        "score": float(score),
        "band": uw.band,
        "decision": uw.decision,
        "default_probability": float(pd),
        "advance_rate": str(advance_rate),
        "principal_usd": str(principal),
        "implied_apr": float(implied_apr) if implied_apr is not None else None,
        "priced_spread": uw.priced_spread,
        "expected_loss_usd": uw.expected_loss_usd,
        "requires_insurance": uw.requires_insurance,
        "pool_cost_apr": float(policy.pool_cost_apr),
        "term_days": term_days,
        "available_liquidity": str(available),
        "cycle_remaining": str(cycle_remaining),
    }

    def block(rule, why):
        return _record(invoice, AgentDecision.Action.BLOCKED, rule, why,
                       inputs=inputs, amount=principal, trigger=trigger)

    def skip(rule, why):
        return _record(invoice, AgentDecision.Action.SKIPPED, rule, why,
                       inputs=inputs, amount=principal, trigger=trigger)

    # 2. Underwriting gate — only APPROVE is auto-fundable.
    if uw.decision != "APPROVE":
        if uw.gates_failed:
            return skip("gate_failed",
                        f"Underwriting hard-gate failed ({', '.join(uw.gates_failed)}); not financeable.")
        return skip("not_approved",
                    f"Underwriting decision is {uw.decision} (score {score:.0f}, "
                    f"needs ≥{policy.min_score:.0f}). Left for a human.")
    if score < policy.min_score:
        return skip("below_min_score",
                    f"Score {score:.0f} below the agent's auto-fund floor ({policy.min_score:.0f}).")

    # 3. Compliance guardrail — exporter must hold an on-chain KYC credential
    #    (this is the "compliant capital" check: the pool only funds KYC'd paper).
    if policy.require_kyc:
        cred = xrpl_services.has_credential(invoice.creditor_address, pool.issuer_address)
        if not cred.get("verified"):
            return block("no_kyc",
                         f"Exporter {invoice.creditor_name} has no accepted on-chain KYC "
                         f"credential (XLS-70) — compliance guardrail blocks funding.")
        inputs["kyc_verified"] = True

    # 4. Liquidity — is there enough compliant capital free in the vault?
    if principal > available:
        return block("no_liquidity",
                     f"Advance ${principal:,.0f} exceeds free pool liquidity "
                     f"${available:,.0f}. Waiting for capital.")

    # 5. Spending limits — institutional control over the autonomous actor.
    if principal > policy.max_advance_per_invoice:
        return block("over_invoice_limit",
                     f"Advance ${principal:,.0f} exceeds the per-invoice limit "
                     f"${policy.max_advance_per_invoice:,.0f}.")
    if principal > cycle_remaining:
        return block("spending_limit",
                     f"Advance ${principal:,.0f} would breach the ${policy.max_advance_per_cycle:,.0f} "
                     f"per-cycle spending cap (${cycle_remaining:,.0f} left this cycle).")

    # 6. Risk-adjusted spread — the core rule. Fund only if the fee we earn beats
    #    the cost of capital AFTER expected credit loss. This is why the agent
    #    never funds cheap-because-bad paper.
    pd_annual = _annualized_pd(pd, term_days)
    expected_loss_apr = (pd_annual * (Decimal("1") - policy.recovery_rate)).quantize(Decimal("0.0001"))
    net_spread = None
    if implied_apr is not None:
        net_spread = (implied_apr - policy.pool_cost_apr - expected_loss_apr).quantize(Decimal("0.0001"))
        inputs["expected_loss_apr"] = float(expected_loss_apr)
        inputs["net_spread_apr"] = float(net_spread)
    if policy.require_spread and (net_spread is None or net_spread <= ZERO):
        return block("spread_too_thin",
                     f"Risk-adjusted spread {((net_spread or ZERO) * 100):.2f}% ≤ 0 "
                     f"(fee {((implied_apr or ZERO) * 100):.2f}% − cost {policy.pool_cost_apr * 100:.2f}% "
                     f"− expected loss {expected_loss_apr * 100:.2f}%). Not worth the risk.")

    # 7. All guardrails clear → originate the advance on-chain.
    spread_txt = f"+{net_spread * 100:.2f}% net spread" if net_spread is not None else "spread n/a"
    try:
        result = financing.finance_invoice(invoice, financed_by="agent")
    except financing.FinancingError as exc:
        return _record(invoice, AgentDecision.Action.BLOCKED, "finance_precondition", str(exc),
                       inputs=inputs, amount=principal, trigger=trigger)
    except Exception as exc:  # XRPL / network
        return _record(invoice, AgentDecision.Action.ERROR, "onchain_error",
                       f"On-chain financing failed: {exc}", inputs=inputs, amount=principal,
                       trigger=trigger)

    loan = result.get("loan", {})
    receivable = result.get("receivable", {})
    payout = result.get("payout_amount")
    cur = result.get("payout_currency")
    rationale = (
        f"Funded ${principal:,.0f} → {invoice.creditor_name}: SAT/CFDI clear, "
        f"KYC ✓, score {score:.0f}/{uw.band}, default prob {pd * 100:.1f}%, "
        f"priced {((implied_apr or ZERO) * 100):.1f}% APR > pool cost {policy.pool_cost_apr * 100:.1f}% "
        f"({spread_txt}). Delivered {payout} {cur} from the XLS-65 vault."
    )
    return _record(
        invoice, AgentDecision.Action.ACTED, "auto_fund", rationale,
        inputs={**inputs, "result": {"loan": loan, "receivable": receivable,
                                     "payout_amount": payout, "payout_currency": cur}},
        amount=principal,
        tx_hash=loan.get("tx_hash", "") or "",
        loan_id=loan.get("loan_id", "") or "",
        mpt_issuance_id=receivable.get("mpt_issuance_id", "") or "",
        trigger=trigger,
    )


def settle_matured_invoice(invoice: Invoice, *, trigger: str) -> AgentDecision:
    """
    Close ONE matured advance on-chain through the same true-sale settlement path a
    human click uses: the buyer repays the assigned receivable to the factor, the
    XLS-66 loan is cleared back into the XLS-65 vault with lender yield, and a
    REPAID event is appended to the exporter's on-chain credit history. Returns the
    AgentDecision recorded.
    """
    usd = settings.XRPL_STABLECOIN_CURRENCY
    principal = invoice.financed_amount or ZERO
    inputs = {
        "reference": getattr(invoice, "reference", ""),
        "face_usd": str(invoice.amount),
        "financed_usd": str(principal),
        "due_date": invoice.due_date.isoformat() if invoice.due_date else None,
        "loan_id": invoice.loan_id,
    }

    try:
        result = financing.settle_invoice(invoice)
    except financing.FinancingError as exc:
        return _record(invoice, AgentDecision.Action.BLOCKED, "settle_precondition", str(exc),
                       inputs=inputs, amount=principal, trigger=trigger)
    except Exception as exc:  # XRPL / network
        return _record(invoice, AgentDecision.Action.ERROR, "onchain_settle_error",
                       f"On-chain settlement failed: {exc}", inputs=inputs, amount=principal,
                       trigger=trigger)

    repay = result.get("repayment_usd")
    repay_dec = Decimal(str(repay)) if repay is not None else principal
    rationale = (
        f"Settled {inputs['reference'] or invoice.creditor_name} at maturity: the buyer paid the "
        f"${invoice.amount:,.0f} receivable to the factor, the XLS-66 loan was repaid "
        f"({repay} {usd}) into the XLS-65 vault with lender yield, and a REPAID event was "
        f"written to the exporter's on-chain credit history."
    )
    return _record(
        invoice, AgentDecision.Action.SETTLED, "auto_settle", rationale,
        inputs={**inputs, "result": result},
        amount=repay_dec,
        tx_hash=result.get("repayment_tx_hash", "") or "",
        loan_id=invoice.loan_id or "",
        trigger=trigger,
    )


# A cycle held longer than this is presumed crashed and its lock is reclaimable.
STALE_TICK = timedelta(minutes=10)


def run_cycle(trigger: str = "loop") -> dict:
    """
    One full agent pass, guarded by a single-flight lock.

    Two ticks must never run at once — the polling loop overlapping a manual
    ``POST /agent/tick/`` would otherwise each start from a fresh
    ``max_advance_per_cycle`` budget and collectively spend up to 2× the cap. The
    lock is claimed with one atomic conditional UPDATE (reclaimable if stale), so
    a concurrent tick is skipped rather than double-spending.
    """
    policy = AgentPolicy.load()
    if not policy.enabled:
        return {"enabled": False, "considered": 0, "funded": 0, "decisions": [],
                "detail": "Agent is disabled (kill switch off)."}

    now = timezone.now()
    claimed = AgentPolicy.objects.filter(pk=policy.pk).filter(
        Q(tick_running=False) | Q(tick_started_at__isnull=True) | Q(tick_started_at__lt=now - STALE_TICK)
    ).update(tick_running=True, tick_started_at=now)
    if not claimed:
        return {"enabled": True, "considered": 0, "funded": 0, "settled": 0,
                "decisions": [], "decision_ids": [],
                "detail": "A cycle is already running — skipped to avoid double-spend."}
    try:
        return _run_cycle_inner(trigger=trigger)
    finally:
        AgentPolicy.objects.filter(pk=policy.pk).update(tick_running=False)


def _run_cycle_inner(trigger: str = "loop") -> dict:
    """One full agent pass over all DRAFT invoices. Caller (run_cycle) holds the lock."""
    policy = AgentPolicy.load()

    pool = LendingPool.current()
    if not pool:
        return {"enabled": True, "considered": 0, "funded": 0, "decisions": [],
                "detail": "No lending pool — run `python manage.py seed_demo`."}

    usd = settings.XRPL_STABLECOIN_CURRENCY
    vault = xrpl_services.vault_info(pool.vault_id) or {}
    available = Decimal(vault.get("assets_available") or "0")
    cycle_remaining = Decimal(policy.max_advance_per_cycle)

    drafts = list(Invoice.objects.filter(status=Invoice.Status.DRAFT).order_by("created_at"))
    decisions = []
    funded = 0
    for invoice in drafts:
        decision = evaluate_invoice(
            invoice, policy, pool,
            available=available, cycle_remaining=cycle_remaining, trigger=trigger,
        )
        decisions.append(decision)
        if decision.action == AgentDecision.Action.ACTED:
            funded += 1
            spent = decision.amount or ZERO
            cycle_remaining -= spent
            # Re-read free liquidity after deploying capital.
            available = Decimal((xrpl_services.vault_info(pool.vault_id) or {}).get("assets_available") or "0")

    # Settlement pass — close matured advances on-chain (buyer repays at maturity →
    # loan cleared into the vault with yield). Returns capital, so it runs under the
    # same kill switch but no spending guardrail. Only invoices that have actually
    # reached maturity are touched, so a not-yet-due advance never produces a row.
    today = timezone.now().date()
    matured = list(
        Invoice.objects.filter(status=Invoice.Status.FINANCED, due_date__lte=today)
        .filter(loan_id__isnull=False).exclude(loan_id="").order_by("due_date")
    )
    settled = 0
    settled_total = ZERO
    for invoice in matured:
        decision = settle_matured_invoice(invoice, trigger=trigger)
        decisions.append(decision)
        if decision.action == AgentDecision.Action.SETTLED:
            settled += 1
            settled_total += decision.amount or ZERO
            # Capital flows back into the vault — refresh free liquidity.
            available = Decimal((xrpl_services.vault_info(pool.vault_id) or {}).get("assets_available") or "0")

    return {
        "enabled": True,
        "trigger": trigger,
        "considered": len(drafts),
        "funded": funded,
        "matured": len(matured),
        "settled": settled,
        "settled_total_usd": str(settled_total),
        "asset_currency": usd,
        "available_after": str(available),
        "cycle_remaining_after": str(cycle_remaining),
        "decision_ids": [d.id for d in decisions],
    }
