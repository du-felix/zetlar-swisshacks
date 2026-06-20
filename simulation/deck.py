#!/usr/bin/env python3
"""
Build a slide deck (PDF) summarising the risk statistics from the leverage study.

    python deck.py            # -> Float_Risk_Analysis.pdf

Charts are generated live from the same engine that `validate.py` checks, so
every figure in the deck is reproducible. Summary numbers (ROI table, wipe
probabilities) are reproducible via `roi.py`.
"""

from __future__ import annotations

import textwrap
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.patches import Rectangle, FancyBboxPatch
from matplotlib.ticker import PercentFormatter

from leverage_sim import TowerParams, simulate, summarize, sweep_1d, scenarios

# ---- palette -------------------------------------------------------------- #
NAVY   = "#16243f"
ACCENT = "#2166ac"
PROFIT = "#1b7837"
LOSS   = "#b2182b"
GOLD   = "#c8901a"
GREY   = "#5a5a5a"
LIGHT  = "#eef1f6"
NSIM   = 150_000

plt.rcParams.update({
    "font.size": 12, "axes.grid": True, "grid.alpha": 0.22, "axes.axisbelow": True,
    "axes.spines.top": False, "axes.spines.right": False,
})

W, H = 13.33, 7.5     # 16:9


# --------------------------------------------------------------------------- #
#  Slide scaffolding
# --------------------------------------------------------------------------- #
def slide(title, kicker=""):
    fig = plt.figure(figsize=(W, H)); fig.patch.set_facecolor("white")
    band = fig.add_axes([0, 0.88, 1, 0.12]); band.axis("off")
    band.add_patch(Rectangle((0, 0), 1, 1, color=NAVY))
    band.text(0.035, 0.60, title, color="white", fontsize=25, fontweight="bold", va="center")
    if kicker:
        band.text(0.037, 0.18, kicker, color="#a9c0e0", fontsize=12.5, va="center")
    return fig


def why(fig, text, page):
    bh = 0.115
    fig.patches.append(Rectangle((0, 0), 1, bh, transform=fig.transFigure,
                                 color=LIGHT, zorder=-5))
    fig.text(0.035, bh - 0.028, "Why it matters", color=GOLD, fontsize=10.5,
             fontweight="bold", va="center")
    fig.text(0.965, bh - 0.028, f"{page}", color=GREY, fontsize=10, ha="right", va="center")
    wrapped = textwrap.fill(text, width=118)
    fig.text(0.035, 0.018, wrapped, color="#1c1c1c", fontsize=11.2, va="bottom")


def stat(fig, x, y, big, label, color=NAVY, big_size=40):
    fig.text(x, y, big, color=color, fontsize=big_size, fontweight="bold",
             ha="center", va="center")
    fig.text(x, y - 0.085, label, color=GREY, fontsize=12, ha="center", va="center")


def chart_axes(fig, rect=(0.46, 0.21, 0.46, 0.57)):
    return fig.add_axes(list(rect))


# --------------------------------------------------------------------------- #
#  Live data for the charts
# --------------------------------------------------------------------------- #
BASE = scenarios.BASE.copy(n_sims=NSIM)


def fig_leverage_cliff(ax):
    sw = sweep_1d(BASE, "ltv", np.linspace(0.6, 1.25, 22), n_sims=90_000)
    e0 = sw["e0"]; stable = e0 > 0.25 * np.nanmax(e0)
    x = sw.values
    ax.plot(x, sw["mean_roe"], color=ACCENT, lw=3, marker="o", ms=4, label="mean ROE")
    st = sw["mean_roe"][stable]
    ax.set_ylim(min(0, st.min()) - 0.02, st.max() + 0.05)
    ax.axhline(0, color=GREY, lw=1, ls=":")
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("leverage (LTV)"); ax.set_ylabel("mean ROE", color=ACCENT)
    ax.tick_params(axis="y", labelcolor=ACCENT)
    a2 = ax.twinx(); a2.grid(False)
    a2.plot(x, sw["prob_ruin"], color=LOSS, lw=3, marker="s", ms=4, label="P(ruin)")
    a2.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    a2.set_ylabel("P(ruin)", color=LOSS); a2.tick_params(axis="y", labelcolor=LOSS)
    a2.set_ylim(bottom=0)
    if (~stable).any():
        a2.axvspan(x[~stable].min(), x.max(), color=LOSS, alpha=0.06)


def fig_distribution(ax):
    res = simulate(BASE)
    s = summarize(res)
    roe = res.roe[np.isfinite(res.roe)]
    lo = max(-1.0, np.quantile(roe, 0.0005)); hi = np.quantile(roe, 0.9999)
    ax.hist(roe, bins=np.linspace(lo, hi, 90), color=ACCENT, alpha=0.55)
    ax.set_yscale("log")
    for v, c, lab in [(s.var95, PROFIT, f"VaR95 {s.var95*100:.1f}%"),
                      (s.cvar95, LOSS, f"CVaR95 {s.cvar95*100:.0f}%")]:
        ax.axvline(v, color=c, lw=2.4, ls="--")
        ax.text(v, ax.get_ylim()[1]*0.5, " "+lab, color=c, rotation=90, fontsize=10, va="top")
    ax.axvline(0, color=GREY, lw=1, ls=":")
    ax.xaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("return on equity (per cycle)"); ax.set_ylabel("scenarios (log)")
    return s


def fig_correlation(ax):
    rhos = [0.0, 0.05, 0.15, 0.30, 0.50]
    mean, ruin = [], []
    for r in rhos:
        s = summarize(simulate(BASE.copy(correlation=r)))
        mean.append(s.mean_roe); ruin.append(s.prob_ruin)
    ax.plot(rhos, mean, color=PROFIT, lw=3, marker="o", ms=6, label="mean ROE")
    ax.axhline(0, color=GREY, lw=1, ls=":")
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("asset correlation  ρ"); ax.set_ylabel("mean ROE", color=PROFIT)
    ax.tick_params(axis="y", labelcolor=PROFIT)
    a2 = ax.twinx(); a2.grid(False)
    a2.plot(rhos, ruin, color=LOSS, lw=3, marker="^", ms=7, label="P(ruin)")
    a2.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    a2.set_ylabel("P(ruin)", color=LOSS); a2.tick_params(axis="y", labelcolor=LOSS)
    a2.set_ylim(bottom=0)
    return mean, ruin


# --------------------------------------------------------------------------- #
#  Build the deck
# --------------------------------------------------------------------------- #
def build(path="Float_Risk_Analysis.pdf"):
    with PdfPages(path) as pdf:
        # 1 — TITLE
        fig = plt.figure(figsize=(W, H)); fig.patch.set_facecolor(NAVY)
        fig.text(0.5, 0.70, "Float — Risk Analysis", color="white", fontsize=44,
                 fontweight="bold", ha="center")
        fig.text(0.5, 0.585, "Leveraged invoice-factoring on XRPL — what the statistics say",
                 color="#a9c0e0", fontsize=18, ha="center")
        fig.text(0.5, 0.40, "Monte-Carlo study  ·  300,000+ paths per scenario  ·  "
                 "one-factor credit correlation  ·  26 validated invariants",
                 color="#cdd8ea", fontsize=13, ha="center")
        fig.add_axes([0.30, 0.32, 0.40, 0.004]).axis("off")
        fig.patches.append(Rectangle((0.30, 0.33), 0.40, 0.004, transform=fig.transFigure,
                                     color=GOLD))
        fig.text(0.5, 0.16, "Every number reproducible:  python validate.py · roi.py · deck.py",
                 color="#8aa0c0", fontsize=11.5, ha="center", style="italic")
        pdf.savefig(fig, facecolor=NAVY); plt.close(fig)

        # 2 — METHOD + the one identity
        fig = slide("The method, and the one equation behind every result",
                    "A Monte-Carlo engine, validated to machine precision")
        stat(fig, 0.20, 0.66, "300k+", "paths simulated per scenario")
        stat(fig, 0.50, 0.66, "26/26", "analytical invariants verified", color=PROFIT)
        stat(fig, 0.80, 0.66, "0.06s", "to run 300k × 8-rung paths")
        fig.patches.append(FancyBboxPatch((0.12, 0.30), 0.76, 0.14,
                           boxstyle="round,pad=0.01", transform=fig.transFigure,
                           facecolor=LIGHT, edgecolor=ACCENT, lw=1.5))
        fig.text(0.5, 0.40, "profit  =  Σ (payoff − price)  −  r · Σ loans",
                 fontsize=23, ha="center", fontweight="bold", color=NAVY)
        fig.text(0.5, 0.335, "Leverage does not change the sum of invoice outcomes — it only "
                 "adds interest cost and shrinks the equity base.",
                 fontsize=12.5, ha="center", color=GREY)
        why(fig, "The headline conclusion — return and risk amplify together — is structural, "
                 "derived from the cash flows, not an assumption. So it is auditable, not a guess.", 2)
        pdf.savefig(fig); plt.close(fig)

        # 3 — ROI reality
        fig = slide("Returns are real — but equity-like, not a stable yield",
                    "$100,000 of equity, realistic 2%/cycle spread, ~4 cycles/year")
        rows = [
            ("Prudent  (~2.7x leverage)", "+17.5%", "+8.9%", "−45%", "1 in 6"),
            ("Moderate (~6.4x leverage)", "+42%",  "+22.8%", "−63%", "1 in 4"),
        ]
        ax = fig.add_axes([0.06, 0.30, 0.88, 0.50]); ax.axis("off")
        cols = ["", "typical year", "average year", "bad year (5th pct)", "down years"]
        xpos = [0.02, 0.40, 0.58, 0.76, 0.92]
        for xp, c in zip(xpos, cols):
            ax.text(xp, 0.92, c, fontsize=12.5, fontweight="bold", color=NAVY,
                    ha="left" if xp < 0.1 else "center")
        for i, r in enumerate(rows):
            yy = 0.66 - i*0.26
            ax.add_patch(Rectangle((0, yy-0.10), 1, 0.20, color=LIGHT if i % 2 else "white"))
            ax.text(xpos[0], yy, r[0], fontsize=13.5, va="center", fontweight="bold")
            for xp, val, col in zip(xpos[1:], r[1:4], [PROFIT, PROFIT, LOSS]):
                ax.text(xp, yy, val, fontsize=17, va="center", ha="center",
                        color=col, fontweight="bold")
            ax.text(xpos[4], yy, r[4], fontsize=13, va="center", ha="center", color=GREY)
        fig.text(0.5, 0.20, "“700% / year” was an optimizer artifact — an uncompetitive "
                 "4.5%/quarter spread pegged at 14× leverage. Not a real number.",
                 fontsize=12.5, ha="center", color=LOSS, style="italic")
        why(fig, "This is an equity return with a fat left tail, not a 'safe 8%' product. "
                 "That single fact dictates how you structure and sell it.", 3)
        pdf.savefig(fig); plt.close(fig)

        # 4 — leverage cliff
        fig = slide("Leverage amplifies both ways — and ruin has a cliff",
                    "Sweeping leverage (LTV), all else fixed")
        fig_leverage_cliff(chart_axes(fig))
        stat(fig, 0.25, 0.62, "≈ 0%", "ruin until the cliff", color=PROFIT, big_size=34)
        stat(fig, 0.25, 0.38, "vertical", "ruin past the knee", color=LOSS, big_size=30)
        why(fig, "There is a knee where ruin goes vertical as equity thins. A hard maximum-"
                 "leverage covenant — set below that knee — is the single most important control.", 4)
        pdf.savefig(fig); plt.close(fig)

        # 5 — VaR vs CVaR
        fig = slide("Standard risk metrics lie; Expected Shortfall doesn't",
                    "Distribution of per-cycle return on equity (log scale)")
        s = fig_distribution(chart_axes(fig))
        stat(fig, 0.25, 0.62, f"{s.var95*100:+.1f}%", "VaR 95  (looks safe)", color=PROFIT, big_size=40)
        stat(fig, 0.25, 0.36, f"{s.cvar95*100:.0f}%", "CVaR 95  (the real tail)", color=LOSS, big_size=40)
        why(fig, "The 95% VaR is POSITIVE because losses are rare — a VaR-only report would call "
                 "a tail-heavy book 'safe'. Always price the tail with CVaR / Expected Shortfall.", 5)
        pdf.savefig(fig); plt.close(fig)

        # 6 — correlation
        fig = slide("Correlation is the silent killer", "Same marginal default rates, rising co-movement")
        mean, ruin = fig_correlation(chart_axes(fig))
        stat(fig, 0.25, 0.62, "flat", "mean ROE vs ρ", color=PROFIT, big_size=34)
        mult = ruin[-1] / max(ruin[0], 1e-9)
        stat(fig, 0.25, 0.36, f"×{mult:.0f}", "P(ruin), ρ: 0 → 0.5", color=LOSS, big_size=40)
        why(fig, "Concentration in one corridor (MX→US) makes defaults co-move. Correlation barely "
                 "touches the average but multiplies ruin — it is what sinks single-niche credit books.", 6)
        pdf.savefig(fig); plt.close(fig)

        # 7 — "wiped"
        fig = slide("“Wiped” — the tail in plain numbers", "Moderate config, ~6.4× leverage")
        fig.text(0.5, 0.78, "Equity is only 15.6% of the book → a 15.6% loss on the book = "
                 "100% of your equity, gone.", fontsize=14, ha="center", color=NAVY)
        stat(fig, 0.27, 0.52, "1.2% / yr", "wiped in a normal market  (1 in 83)", color=GREY, big_size=34)
        stat(fig, 0.73, 0.52, "12.5% / yr", "wiped in a downturn  (1 in 8)", color=LOSS, big_size=34)
        fig.text(0.5, 0.26, "Non-recourse: your maximum loss is your equity. Losses beyond it hit "
                 "the senior lenders (the vault) — that is the equity tranche's job.",
                 fontsize=12.5, ha="center", color=GREY)
        why(fig, "The leverage that hands you the 40% upside is the same dial that manufactures the "
                 "wipeout. You cannot keep one without the other — so size the leverage deliberately.", 7)
        pdf.savefig(fig); plt.close(fig)

        # 8 — carry knife-edge at scale
        fig = slide("At $500M the danger is the carry knife-edge, not the size",
                    "Returns are scale-invariant; what changes at scale is the spread")
        fig.text(0.5, 0.74, "Scaling compresses the spread you can charge toward your funding cost.",
                 fontsize=14, ha="center", color=NAVY)
        stat(fig, 0.27, 0.50, "1.3% vs 1.5%", "spread vs funding cost", color=NAVY, big_size=30)
        stat(fig, 0.73, 0.50, "−1.3% / yr", "expected return turns NEGATIVE", color=LOSS, big_size=34)
        fig.text(0.5, 0.24, "Below break-even carry, leverage destroys value instead of amplifying it. "
                 "The whole game is keeping spread > funding cost.",
                 fontsize=12.5, ha="center", color=GREY)
        why(fig, "Scaling by chasing volume into thin spreads is how this asset class blows up. "
                 "Discipline (underwriting + cheap senior funding) is the moat, not size.", 8)
        pdf.savefig(fig); plt.close(fig)

        # 9 — bottom line
        fig = slide("Bottom line", "What the statistics say, and what to build on them")
        verdicts = [
            (PROFIT, "GOOD as:", "a disciplined, lightly-levered (2–3×), diversified, transparent "
                                 "trade-finance product targeting ~8–15% net."),
            (LOSS, "NOT as:", "the 30–40%+ 'high-ROE' vehicle — that return is hidden compensation "
                              "for a wipeout tail."),
        ]
        for i, (c, head, body) in enumerate(verdicts):
            yy = 0.70 - i*0.16
            fig.text(0.06, yy, head, fontsize=16, fontweight="bold", color=c)
            fig.text(0.20, yy, body, fontsize=13.5, color="#1c1c1c", va="center")
        fig.text(0.06, 0.40, "Why blockchain at all — the four institutional pulls:",
                 fontsize=13.5, fontweight="bold", color=NAVY)
        pulls = ["Instant atomic settlement", "24/7 liquidity",
                 "Collateral mobility", "On-chain transparency (anti-Greensill)"]
        for i, p in enumerate(pulls):
            fig.text(0.08 + (i % 2)*0.46, 0.32 - (i // 2)*0.07, "•  " + p,
                     fontsize=13, color=ACCENT)
        why(fig, "The model tells you the SHAPE of the risk; execution — underwriting, "
                 "diversification, funding cost, leverage discipline — decides the verdict.", 9)
        pdf.savefig(fig); plt.close(fig)

        d = pdf.infodict()
        d["Title"] = "Float — Risk Analysis"
        d["Author"] = "Float / leverage_sim"
        d["Subject"] = "Statistical findings of the leveraged invoice-factoring Monte-Carlo study"
    print(f"wrote {path}")


if __name__ == "__main__":
    build()
