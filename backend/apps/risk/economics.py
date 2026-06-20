"""
Expected-loss and unit-economics math for one financed invoice.

Pure functions, no I/O. The point of this module is to SHOW — with numbers — that
small-ticket thin-file paper is both *profitable* and *fundable* once you anchor
on the buyer and wrap the buyer-default risk in trade-credit insurance.

All rates are decimals (0.03 = 3%). Money is plain float USD for readability;
this is illustrative pricing, not ledger accounting (the real settlement amounts
live on XRPL / in the invoice records).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

from . import weights


@dataclass
class ExpectedLoss:
    pd: float                 # probability of (buyer) default over the term
    lgd: float                # loss given default after recourse/insurance
    ead: float                # exposure at default (= advance, USD)
    expected_loss: float      # PD × LGD × EAD, USD
    el_rate: float            # expected_loss / face — comparable across ticket sizes
    insured: bool

    def to_dict(self) -> dict:
        return asdict(self)


def expected_loss(
    *,
    face_value: float,
    advance_rate: float,
    pd: float,
    insured: bool,
    lgd_base: float = weights.LGD_BASE,
    insurance_coverage: float = weights.INSURANCE_COVERAGE_DEFAULT,
) -> ExpectedLoss:
    """
    EL = PD × LGD × EAD.

    Insurance is modelled as a reduction in LGD: a policy covering ``coverage`` of
    the loss multiplies LGD by ``(1 - coverage)``. That is the whole de-risking
    thesis in one line — cover turns a 55% LGD into ~5.5%.
    """
    ead = face_value * advance_rate
    lgd = lgd_base * (1.0 - insurance_coverage) if insured else lgd_base
    el = pd * lgd * ead
    return ExpectedLoss(
        pd=pd,
        lgd=lgd,
        ead=ead,
        expected_loss=el,
        el_rate=(el / face_value if face_value else 0.0),
        insured=insured,
    )


@dataclass
class UnitEconomics:
    insured: bool
    face_value: float
    advance: float                 # capital deployed (USD)
    term_days: int
    discount_fee: float            # gross revenue: discount_rate × face
    funding_cost: float            # advance × cost_of_capital × term/yr
    insurance_cost: float          # premium on insured exposure × term/yr
    expected_loss: float           # EL in USD
    net_profit: float              # fee − funding − insurance − EL
    net_spread_annualized: float   # net_profit / advance, annualised — the headline

    def to_dict(self) -> dict:
        return asdict(self)


def unit_economics(
    *,
    face_value: float,
    advance_rate: float,
    el: ExpectedLoss,
    insured: bool,
    discount_rate: float = weights.DEFAULT_DISCOUNT_RATE,
    term_days: int = weights.DEFAULT_TERM_DAYS,
    cost_of_capital: float = weights.DEFAULT_COST_OF_CAPITAL,
    insurance_cost_rate: float = weights.DEFAULT_INSURANCE_COST_RATE,
) -> UnitEconomics:
    """
    Per-deal P&L for a ``term_days`` hold. Net spread is annualised on deployed
    capital so tickets of different size/term compare directly.
    """
    year_fraction = term_days / 365.0
    advance = face_value * advance_rate

    discount_fee = discount_rate * face_value
    funding_cost = advance * cost_of_capital * year_fraction
    insurance_cost = (advance * insurance_cost_rate * year_fraction) if insured else 0.0

    net_profit = discount_fee - funding_cost - insurance_cost - el.expected_loss
    net_spread_annualized = (net_profit / advance / year_fraction) if advance else 0.0

    return UnitEconomics(
        insured=insured,
        face_value=face_value,
        advance=advance,
        term_days=term_days,
        discount_fee=discount_fee,
        funding_cost=funding_cost,
        insurance_cost=insurance_cost,
        expected_loss=el.expected_loss,
        net_profit=net_profit,
        net_spread_annualized=net_spread_annualized,
    )


def compare_insurance(
    *,
    face_value: float,
    advance_rate_uninsured: float,
    advance_rate_insured: float,
    pd: float,
    **economics_kwargs,
) -> dict:
    """
    Side-by-side with vs without trade-credit cover, so the effect on expected
    loss AND net spread is visible at a glance.
    """
    el_un = expected_loss(face_value=face_value, advance_rate=advance_rate_uninsured,
                          pd=pd, insured=False)
    el_in = expected_loss(face_value=face_value, advance_rate=advance_rate_insured,
                          pd=pd, insured=True)
    return {
        "uninsured": {
            "expected_loss": el_un.to_dict(),
            "economics": unit_economics(
                face_value=face_value, advance_rate=advance_rate_uninsured,
                el=el_un, insured=False, **economics_kwargs
            ).to_dict(),
        },
        "insured": {
            "expected_loss": el_in.to_dict(),
            "economics": unit_economics(
                face_value=face_value, advance_rate=advance_rate_insured,
                el=el_in, insured=True, **economics_kwargs
            ).to_dict(),
        },
    }
