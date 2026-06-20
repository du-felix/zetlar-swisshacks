"""
Editable factor/weight configuration for the buyer-anchored decisioning model.

EVERYTHING the model uses is here — no magic numbers buried in the logic. Each
constant carries the rationale for its value so an underwriter (or a judge) can
challenge and tune it. Numbers are illustrative and marked as assumptions; they
encode a thesis, not a calibration on real loss data.

CORE THESIS: we underwrite the BUYER (the US obligor who actually pays), not the
thin-file Mexican exporter, and we de-risk STRUCTURALLY (verification gates +
trade-credit insurance + concentration limits) rather than by "being smarter".
"""
from __future__ import annotations

# --------------------------------------------------------------------------- #
# Layer weights — how the three risk layers combine into one 0–100 score.     #
# Buyer dominates by design: a confirmed invoice from a strong US buyer is the #
# credit. Invoice-behavior is fraud screening on the paper. Exporter is        #
# delivery/thin-file risk — deliberately small AND floored (see below) so a    #
# thin file can never sink a buyer-confirmed deal.                             #
# --------------------------------------------------------------------------- #
LAYER_WEIGHTS = {
    "buyer": 0.70,             # the deal lives or dies on the buyer
    "invoice_behavior": 0.18,  # CFDI fraud signals
    "exporter": 0.12,          # smallest layer, and floored
}

# --- Buyer layer (0–100) ---------------------------------------------------- #
# Creditworthiness carries it; payment behaviour (days-beyond-terms) adjusts.
BUYER_FACTOR_WEIGHTS = {
    "creditworthiness": 0.65,  # rating / bureau score / financials
    "payment_history": 0.35,   # historical days-beyond-terms (DBT) proxy
}
# No external financials → cap the creditworthiness sub-score (we can't fully
# trust an unfinancialed obligor), but don't zero it — payment proxies still count.
BUYER_NO_FINANCIALS_CAP = 75.0
# Each day-beyond-terms costs this many points, capped, so a chronic-late but
# ultimately-paying buyer is penalised without being auto-declined.
DBT_POINTS_PER_DAY = 1.5
DBT_MAX_PENALTY = 45.0

# Buyer confirmation (reverse-factoring approval) is a DECISION gate, not a score:
# an UNCONFIRMED invoice can never be APPROVE — it caps at REVIEW (hold). This is
# what makes a thin exporter safe: we only auto-approve buyer-acknowledged paper.
CONFIRMATION_REQUIRED_FOR_APPROVE = True

# --- Exporter layer (0–100) ------------------------------------------------- #
# Thin-file friendly: tenure + export frequency + CFDI history depth. Used to
# SIZE LIMITS, not to decline a buyer-confirmed invoice — hence the floor.
EXPORTER_FACTOR_WEIGHTS = {
    "tenure": 0.40,
    "frequency": 0.30,
    "cfdi_depth": 0.30,
}
EXPORTER_SCORE_FLOOR = 45.0          # a brand-new exporter still scores ≥ this
EXPORTER_TENURE_FULL_MONTHS = 24.0   # months of trading for a full tenure score
EXPORTER_FREQUENCY_FULL = 24         # exports/yr for a full frequency score
EXPORTER_CFDI_DEPTH_FULL = 100       # historical CFDIs for full depth score

# --- Invoice-behaviour / fraud layer (starts at 100, subtract penalties) ---- #
FRAUD_PENALTIES = {
    "round_tripping": 40,            # circular A→B→A invoicing — strongest fraud tell
    "high_cancellation_rate": 20,    # issuer cancels a lot of CFDIs
    "amount_anomaly": 15,            # invoice value far off the relationship's norm
    "ppd_pue_anomaly": 12,           # payment-method pattern inconsistent with terms
    "new_trading_relationship": 10,  # first invoice between these parties
}
CANCELLATION_RATE_THRESHOLD = 0.10   # issuer cancellation rate above this trips the penalty

# --------------------------------------------------------------------------- #
# Decision thresholds (on the combined 0–100 score, after hard gates).        #
# --------------------------------------------------------------------------- #
APPROVE_THRESHOLD = 70.0
REVIEW_THRESHOLD = 55.0              # below → DECLINE

# --------------------------------------------------------------------------- #
# Advance rate — priced off buyer strength, lifted by insurance.              #
# Interpolated across the financeable score band [REVIEW, 100].               #
# --------------------------------------------------------------------------- #
ADVANCE_AT_FLOOR = 0.70             # weak-but-acceptable buyer, uninsured
ADVANCE_AT_CEILING = 0.90           # top buyer, uninsured
INSURANCE_ADVANCE_BONUS = 0.05      # cover lets us advance more against the same risk
ADVANCE_CAP = 0.95                  # never advance more than this

# --------------------------------------------------------------------------- #
# Expected-loss parameters.   EL = PD(buyer) × LGD × EAD                       #
# --------------------------------------------------------------------------- #
PD_MAX_BUYER = 0.08                 # PD at the financeable floor (strong buyers rarely default)
PD_FLOOR = 0.002                    # even AAA names aren't zero
LGD_BASE = 0.55                     # unsecured cross-border receivable, non-recourse
INSURANCE_COVERAGE_DEFAULT = 0.90   # trade-credit policies typically cover ~90% of loss
# A deal whose UNINSURED expected-loss rate exceeds this needs cover to clear.
# Set at 1.0% so anything short of a top-tier buyer (~score ≥ 72) is steered to
# trade-credit cover — that is the point: insurance is what makes thin-file paper
# DFI-fundable. Strong, low-PD buyers clear without it.
MAX_UNINSURED_EL_RATE = 0.010       # 1.0% of face

# --------------------------------------------------------------------------- #
# Concentration limits + portfolio reserve (structural de-risking).           #
# --------------------------------------------------------------------------- #
MAX_BUYER_CONCENTRATION = 0.20      # ≤20% of the book to any one buyer
MAX_EXPORTER_CONCENTRATION = 0.15   # ≤15% from any one exporter
MAX_SECTOR_CONCENTRATION = 0.30     # ≤30% to any one sector
PORTFOLIO_RESERVE_BASE = 0.02       # 2% base reserve, scaled up by obligor concentration

# Per-deal exposure ceiling (USD), sized by buyer strength, then throttled by
# exporter capacity and remaining concentration headroom. Illustrative.
LIMIT_AT_FLOOR = 25_000             # weak-but-acceptable buyer
LIMIT_AT_CEILING = 500_000          # top buyer

# --------------------------------------------------------------------------- #
# Unit-economics defaults (per deal). Illustrative — override via Context.     #
# --------------------------------------------------------------------------- #
DEFAULT_DISCOUNT_RATE = 0.03        # 3% fee on face for the term
DEFAULT_TERM_DAYS = 60
DEFAULT_COST_OF_CAPITAL = 0.10      # 10% annualised cost of funds
DEFAULT_INSURANCE_COST_RATE = 0.006  # annualised premium as a fraction of insured exposure
