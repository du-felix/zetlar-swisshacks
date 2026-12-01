"""Run all calculations and print every deck metric. `python3 -m model.run`"""
from . import params as P, economics as E, montecarlo as MC

def pct(x, dp=1): return f"{x*100:.{dp}f}%"
def usd(x): return f"${x:,.0f}"

print("="*64); print("ZETLAR — METRIC MODEL  (ideal parameters → every deck number)"); print("="*64)
print(f"face {usd(P.FACE_AVG)} · term {P.TERM_DAYS}d · discount {pct(P.DISCOUNT_RATE)} · advance {pct(P.ADVANCE_RATE)}")
print(f"PD/term {pct(P.PD_TERM)} · LGD {pct(P.LGD_BASE)} · insurance covers {pct(P.INSURANCE_COVERAGE)} · cost-of-capital {pct(P.COST_OF_CAPITAL)}")
print(f"leverage {P.TARGET_LEVERAGE}x · recycling {P.CYCLES_PER_YEAR:.2f}/yr")

print("\n— UNIT ECONOMICS (one deal, per "+str(P.TERM_DAYS)+"-day term) —")
for ins in (False, True):
    u = E.unit_economics(insured=ins)
    print(f"  insured={ins}: fee {usd(u['discount_fee'])}  − funding {usd(u['funding_cost'])}  − ins {usd(u['insurance_cost'])}  − EL {usd(u['expected_loss'])}  = net {usd(u['net_profit'])}   net-spread {pct(u['net_spread_annualized'],2)}  (gross on advance {pct(u['gross_yield_on_advance_apr'])})")

print("\n— LEVERED EQUITY RETURN —")
for ins in (False, True):
    for L in (4.0, 6.4):
        r = E.leverage_economics(leverage=L, insured=ins)
        c = E.compound(500_000, r['apy'], 10)
        print(f"  L={L}x insured={ins}: ROE/cycle {pct(r['roe_cycle'],2)}  APR {pct(r['apr'])}  APY {pct(r['apy'])}  | $500k→{usd(c)} in 10y  carry+={r['carry_positive']}")

print("\n— MONTE-CARLO TAIL (ideal: "+str(P.TARGET_LEVERAGE)+"x, insured) —")
d = MC.equity_return_distribution(P.TARGET_LEVERAGE, insured=True)
print(f"  names {d['names']} · mean ROE/cycle {pct(d['mean_roe_cycle'],2)} · VaR95 {pct(d['var95_cycle'],1)} · CVaR95 {pct(d['cvar95_cycle'],1)} · P(ruin) {pct(d['p_ruin'],2)}")
du = MC.equity_return_distribution(P.TARGET_LEVERAGE, insured=False)
print(f"  (uninsured raw asset) CVaR95 {pct(du['cvar95_cycle'],1)} · VaR95 {pct(du['var95_cycle'],1)} · mean {pct(du['mean_roe_cycle'],2)}")

print("\n— LEVERAGE SWEEP (mean ROE / P(ruin)) → the knee —")
for s in MC.leverage_sweep(insured=True):
    print(f"  {s['leverage']:>4}x : mean {pct(s['mean_roe_cycle'],2):>7}  P(ruin) {pct(s['p_ruin'],2):>6}")

print("\n— CORRELATION EFFECT (the '~10x') —")
ce = MC.correlation_effect()
print(f"  rho {P.CORRELATION_BASE} P(ruin) {pct(ce['base']['p_ruin'],3)}  →  rho {P.CORRELATION_STRESS} P(ruin) {pct(ce['stress']['p_ruin'],3)}   = x{ce['ruin_multiple']:.1f}")
print(f"  mean ROE barely moves: {pct(ce['base']['mean_roe_cycle'],2)} → {pct(ce['stress']['mean_roe_cycle'],2)}")
