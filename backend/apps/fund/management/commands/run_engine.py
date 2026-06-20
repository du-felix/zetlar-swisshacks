"""
Run the origination engine — the "do the trade many times a day, every day" loop.

    python manage.py run_engine                    # one batch, 2 on-chain advances
    python manage.py run_engine --advances 3       # 3 real advances this batch
    python manage.py run_engine --batches 5        # five batches in a row (a 'day')

Each batch originates real XLS-66 advances against the pool (on-chain proof, and
utilisation rises), then projects + records the diversified book's cycle economics
and tail risk. Designed to be safe to run on a schedule (cron / `/loop`): when the
leverage cap is hit, XLS-66 rejects the next loan and the batch stops cleanly.
"""
from django.core.management.base import BaseCommand

from apps.fund import services
from apps.fund.models import StructuredPool


class Command(BaseCommand):
    help = "Originate a batch of advances against the structured pool and record the cycle."

    def add_arguments(self, parser):
        parser.add_argument("--advances", type=int, default=2, help="On-chain advances per batch.")
        parser.add_argument("--batches", type=int, default=1, help="Number of batches to run.")

    def handle(self, *args, **opts):
        w = self.stdout.write
        pool = StructuredPool.current()
        if not pool:
            w(self.style.ERROR("No structured pool — run `python manage.py seed_demo --reset` first."))
            return

        for b in range(max(1, opts["batches"])):
            run = services.run_engine(pool, onchain_advances=opts["advances"], label=f"batch {b + 1}")
            carry = "carry+" if run.carry_positive else self.style.ERROR("NEGATIVE CARRY")
            w(self.style.SUCCESS(f"\nBatch {b + 1}  [{carry}]"))
            w(f"  on-chain advances: {run.onchain_advances}  (principal {run.onchain_principal} USD)")
            for loan in run.onchain_loans:
                w(f"    loan {loan['loan_id'][:18]}…  {loan['principal']} USD  tx {loan['tx_hash'][:16]}…")
            w(f"  book {run.book_size} USD  @ {run.leverage}×  (cover {run.cover_ratio})")
            w(f"  SENIOR  coupon {run.senior_coupon} USD/cycle  → {run.senior_apr:.2%} APR  "
              f"(impair p={run.senior_impair_prob})")
            w(f"  JUNIOR  residual {run.junior_residual} USD/cycle  → {run.junior_apr:.2%} APR "
              f"/ {run.junior_apy:.2%} APY")
            w(f"  JUNIOR  tail/cycle: VaR95 {run.junior_var95:.2%}  CVaR95 {run.junior_cvar95:.2%}  "
              f"wipeout p={run.junior_wipeout_prob}")
