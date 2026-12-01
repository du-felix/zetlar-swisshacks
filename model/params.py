"""
Zetlar — IDEAL PARAMETERS (single source of truth).

Every metric in the pitch deck is derived from the numbers in this file. Change a
value here, re-run `python -m model.run`, and every downstream metric updates.
Nothing is a magic number: each parameter carries its rationale and, where it is
an external fact, a source (see model/SOURCES.md).

Rates are decimals (0.03 == 3%). Money is USD.
"""

# ─── The asset (one invoice) ──────────────────────────────────────────────
FACE_AVG          = 50_000.0   # average invoice ticket (USD). Small enough that
                               #   a pool of them is genuinely diversified.
TERM_DAYS         = 60         # invoice tenor. Self-liquidating; drives recycling.
DISCOUNT_RATE     = 0.03       # 3% fee on FACE for the term (the gross spread).
ADVANCE_RATE      = 0.90       # advance 90% now, hold 10% (exporter first-loss / invoice)
RECOVERY_RATE     = 0.20       # recovery on a defaulted, UNINSURED advance

# ─── Credit risk (from the risk engine / underwriting) ────────────────────
PD_TERM           = 0.015      # buyer probability of default over the 60-day term.
                               #   Investment-grade-ish US obligors; per-name.
LGD_BASE          = 0.55       # loss given default on the advance (EAD), uninsured,
                               #   non-recourse cross-border. (apps/risk/weights.py)
INSURANCE_COVERAGE= 0.90       # trade-credit policy covers ~90% of the loss
INSURANCE_RATE    = 0.006      # annualised premium as a fraction of insured exposure
CORRELATION_BASE  = 0.05       # baseline default co-movement across the book
CORRELATION_STRESS= 0.50       # stressed co-movement (the "silent killer" case)

# ─── Capital structure / funding ──────────────────────────────────────────
COST_OF_CAPITAL   = 0.10       # annualised cost of senior funds (= senior coupon)
MGMT_FEE          = 0.02       # annualised management fee on the book → Zetlar
TARGET_LEVERAGE   = 4.0        # IDEAL operating leverage (book / equity).
                               #   ⇒ equity = 25% of the book, senior = 75%.
                               #   Set BELOW the ruin "knee" (see model/montecarlo.py).
MAX_BUYER_CONC    = 0.15       # concentration cap per buyer as we scale

# ─── Book shape (for the Monte-Carlo) ─────────────────────────────────────
EQUITY            = 1_000_000.0  # 1 unit of junior/equity capital (USD), for sizing
MC_DRAWS          = 200_000      # Monte-Carlo paths
MC_SEED           = 12345        # deterministic → anyone re-running gets the same tail

# ─── Derived helpers ──────────────────────────────────────────────────────
CYCLES_PER_YEAR   = 365.0 / TERM_DAYS      # ≈ 6.08 — the recycling multiple
YEAR_FRACTION     = TERM_DAYS / 365.0
