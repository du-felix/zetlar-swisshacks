# Custodial / Fiat-only Fund Capital — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make investor capital enter the existing structured fund **fiat-only**, with a single `custodian` wallet holding the omnibus on-chain position for both tranches, and add senior redemption.

**Architecture:** Rewrite `apps/fund/services.py` `senior_deposit` / `junior_deposit` so the `custodian` wallet (not a per-investor faucet wallet) holds the assets; add a `senior_redeem` service + view + route; seed the `custodian` wallet. Off-chain `Lender` / `JuniorLender` rows keep tracking committed capital (no units/NAV). All XRPL stays in `apps/xrpl_gateway/services.py`.

**Tech Stack:** Django 5 + DRF, `xrpl-py` (via `apps/xrpl_gateway/services.py`), Postgres/SQLite.

## Global Constraints

- All `xrpl-py` calls go through `apps/xrpl_gateway/services.py`. `apps/fund/services.py` imports it as `xrpl` and calls only existing helpers: `set_trust_line`, `send_iou`, `vault_deposit`, `vault_withdraw`, `loan_broker_cover_deposit`, `authorize_mpt`, `send_mpt`, `create_funded_wallet`.
- Roles: `custodian` (new) holds ALL fund assets (sole vault depositor; sole JUNIOR MPT holder). `broker` = Float manager/originator (posts cover, mints JUNIOR MPT, originates). `issuer` = RLUSD issuer stand-in (mints to custodian on deposit, receives on redeem). Investors are off-chain rows only — never a wallet, never minted to.
- Committed-capital accounting only. **No units/NAV.**
- Junior redemption is **out of scope**.
- Existing `engine.py`, `EngineRun`, `run_engine`, `fund_status`/`_stack`, and the deposit endpoint **routes + signatures** stay unchanged (deposit responses may gain a `custodian_address` key).
- USD currency = `settings.XRPL_STABLECOIN_CURRENCY` (helper `_usd()` already in `fund/services.py`).
- Test interpreter (this worktree has no local `.venv`): `/home/david/workspace/swisshacks/backend/.venv/bin/python`, run from `backend/`. A harmless `UserWarning: No directory at: .../staticfiles/` is not a failure.
- Tests mock `apps.fund.services.xrpl.*` so nothing hits Devnet.

---

### Task 1: Seed the `custodian` wallet

**Files:**
- Modify: `backend/apps/invoices/management/commands/seed_demo.py`
- Test: `backend/apps/fund/tests_custodial.py` (new)

**Interfaces:**
- Produces: an `XrplWallet` with `label="custodian"` after seeding; `"custodian"` present in the command's `DEMO_LABELS` so `--reset` cleans it.

- [ ] **Step 1: Write the failing test**

Create `backend/apps/fund/tests_custodial.py`:

```python
from django.test import TestCase

from apps.invoices.management.commands import seed_demo


class SeedCustodianTest(TestCase):
    def test_custodian_is_a_demo_label(self):
        # The custodian wallet must be tracked so `seed_demo --reset` clears it.
        self.assertIn("custodian", seed_demo.DEMO_LABELS)
```

- [ ] **Step 2: Run it — expect FAIL**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.SeedCustodianTest -v2` (from `backend/`)
Expected: FAIL — `"custodian"` not in `DEMO_LABELS`.

- [ ] **Step 3: Add the custodian to the seed**

In `backend/apps/invoices/management/commands/seed_demo.py`:

1. Add `"custodian"` to the `DEMO_LABELS` collection (find the `DEMO_LABELS = (...)`/`[...]` definition near the top of the file and add the string).
2. After the existing `bank = make_wallet("bank")` line, add:

```python
        custodian = make_wallet("custodian")  # qualified custodian — holds fund assets on behalf of investors
```

3. In the trust-line loop list (the `for wal, currencies in [ ... ]` block), add `(custodian, [usd]),` so the custodian can hold USD/RLUSD.

- [ ] **Step 4: Run it — expect PASS**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.SeedCustodianTest -v2`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/apps/invoices/management/commands/seed_demo.py backend/apps/fund/tests_custodial.py
git commit -m "feat(fund): seed a custodian wallet for the fund"
```

---

### Task 2: Custodial `senior_deposit`

**Files:**
- Modify: `backend/apps/fund/services.py` (`senior_deposit`; add `FundError`)
- Test: `backend/apps/fund/tests_custodial.py`

**Interfaces:**
- Consumes: `custodian` XrplWallet (Task 1), `xrpl.{set_trust_line,send_iou,vault_deposit}`.
- Produces: `senior_deposit(pool, name, amount) -> dict` with keys `tranche="senior", lender_id, custodian_address, deposited, tx_hash, engine_result`; module-level `class FundError(Exception)`.

- [ ] **Step 1: Write the failing tests**

Append to `backend/apps/fund/tests_custodial.py`:

```python
from decimal import Decimal
from unittest import mock

from apps.fund import services as fsvc
from apps.fund.models import StructuredPool
from apps.xrpl_gateway.models import Lender, LendingPool, XrplWallet


def _ok(tx="TX123"):
    return mock.Mock(validated=True, engine_result="tesSUCCESS", tx_hash=tx)


def _pool() -> StructuredPool:
    lp = LendingPool.objects.create(
        vault_id="VAULT1", loan_broker_id="BROKER1", asset_currency="USD",
        issuer_address="rIssuer", broker_address="rBroker",
    )
    return StructuredPool.objects.create(lending_pool=lp)


class SeniorDepositCustodialTest(TestCase):
    def setUp(self):
        self.pool = _pool()
        XrplWallet.objects.create(label="issuer", address="rIssuer", seed="sIssuer")
        XrplWallet.objects.create(label="custodian", address="rCustodian", seed="sCustodian")

    def test_deposit_goes_through_custodian_not_a_new_wallet(self):
        with mock.patch.object(fsvc.xrpl, "create_funded_wallet") as faucet, \
             mock.patch.object(fsvc.xrpl, "set_trust_line", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "vault_deposit", return_value=_ok("DEP1")) as vd:
            result = fsvc.senior_deposit(self.pool, "JPMorgan", Decimal("100000"))

        faucet.assert_not_called()                       # investor never gets a wallet
        self.assertEqual(vd.call_args.args[0], "sCustodian")  # custodian is the depositor
        self.assertFalse(XrplWallet.objects.filter(label__startswith="senior:").exists())
        lender = Lender.objects.get(id=result["lender_id"])
        self.assertEqual(lender.address, "rCustodian")
        self.assertEqual(lender.deposited, Decimal("100000.00"))
        self.assertEqual(result["custodian_address"], "rCustodian")

    def test_failed_vault_deposit_raises_funderror(self):
        bad = mock.Mock(validated=False, engine_result="tecPATH_DRY", tx_hash="")
        with mock.patch.object(fsvc.xrpl, "set_trust_line", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "vault_deposit", return_value=bad):
            with self.assertRaises(fsvc.FundError):
                fsvc.senior_deposit(self.pool, "JPMorgan", Decimal("100000"))
```

- [ ] **Step 2: Run — expect FAIL**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.SeniorDepositCustodialTest -v2`
Expected: FAIL — current `senior_deposit` faucets a wallet (so `create_funded_wallet` IS called) and has no `FundError`.

- [ ] **Step 3: Rewrite `senior_deposit` + add `FundError`**

In `backend/apps/fund/services.py`, add near the top (after `_C = Decimal("0.01")`):

```python
class FundError(Exception):
    """A fund on-chain operation did not validate / settle successfully."""
```

Replace the whole `senior_deposit` function with:

```python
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
```

- [ ] **Step 4: Run — expect PASS**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.SeniorDepositCustodialTest -v2`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/apps/fund/services.py backend/apps/fund/tests_custodial.py
git commit -m "feat(fund): senior deposit is custodial / fiat-only"
```

---

### Task 3: Custodial `junior_deposit`

**Files:**
- Modify: `backend/apps/fund/services.py` (`junior_deposit`)
- Test: `backend/apps/fund/tests_custodial.py`

**Interfaces:**
- Consumes: `custodian` wallet, `broker` wallet, `xrpl.{set_trust_line,send_iou,loan_broker_cover_deposit,authorize_mpt,send_mpt}`, `FundError` (Task 2).
- Produces: `junior_deposit(pool, name, amount) -> dict` with `tranche="junior", junior_lender_id, custodian_address, committed, junior_tokens, cover_tx_hash, mint_tx_hash, engine_result`.

- [ ] **Step 1: Write the failing test**

Append to `backend/apps/fund/tests_custodial.py`:

```python
from apps.fund.models import JuniorLender


class JuniorDepositCustodialTest(TestCase):
    def setUp(self):
        self.pool = _pool()
        self.pool.junior_issuance_id = "MPT1"
        self.pool.junior_issuer_address = "rBroker"
        self.pool.save()
        XrplWallet.objects.create(label="issuer", address="rIssuer", seed="sIssuer")
        XrplWallet.objects.create(label="broker", address="rBroker", seed="sBroker")
        XrplWallet.objects.create(label="custodian", address="rCustodian", seed="sCustodian")

    def test_junior_capital_held_by_custodian(self):
        with mock.patch.object(fsvc.xrpl, "create_funded_wallet") as faucet, \
             mock.patch.object(fsvc.xrpl, "set_trust_line", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()), \
             mock.patch.object(fsvc.xrpl, "loan_broker_cover_deposit", return_value=_ok("COVER1")) as cover, \
             mock.patch.object(fsvc.xrpl, "authorize_mpt", return_value=_ok()) as auth, \
             mock.patch.object(fsvc.xrpl, "send_mpt", return_value=_ok("MINT1")) as mint:
            result = fsvc.junior_deposit(self.pool, "Equity Partner", Decimal("20000"))

        faucet.assert_not_called()
        self.assertEqual(auth.call_args.args[0], "sCustodian")    # custodian opts in to JUNIOR MPT
        self.assertEqual(mint.call_args.args[1], "rCustodian")    # JUNIOR MPT minted TO the custodian
        self.assertEqual(cover.call_args.args[0], "sBroker")      # broker posts the cover
        jl = JuniorLender.objects.get(id=result["junior_lender_id"])
        self.assertEqual(jl.address, "rCustodian")
        self.assertEqual(jl.committed, Decimal("20000.00"))
        self.assertEqual(result["junior_tokens"], 20000)
        self.assertFalse(XrplWallet.objects.filter(label__startswith="junior:").exists())
```

- [ ] **Step 2: Run — expect FAIL**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.JuniorDepositCustodialTest -v2`
Expected: FAIL — current `junior_deposit` faucets a per-investor wallet and mints the MPT to it.

- [ ] **Step 3: Rewrite `junior_deposit`**

Replace the whole `junior_deposit` function in `backend/apps/fund/services.py` with:

```python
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
```

- [ ] **Step 4: Run — expect PASS**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.JuniorDepositCustodialTest -v2`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/apps/fund/services.py backend/apps/fund/tests_custodial.py
git commit -m "feat(fund): junior deposit is custodial / fiat-only"
```

---

### Task 4: Senior redemption (service + view + route + 502 mapping)

**Files:**
- Modify: `backend/apps/fund/services.py` (`senior_redeem`)
- Modify: `backend/apps/fund/views.py` (`senior_redeem` view; `_amount` ≤0 guard; deposit views map `FundError`→502)
- Modify: `backend/apps/fund/urls.py` (route)
- Test: `backend/apps/fund/tests_custodial.py`

**Interfaces:**
- Consumes: `custodian` wallet, `xrpl.{vault_withdraw,send_iou}`, `FundError`, a `Lender` row.
- Produces: `senior_redeem(pool, lender, amount) -> dict` (`tranche="senior", lender_id, redeemed, remaining, tx_hash`); view at `POST /api/fund/senior/redeem/` taking `{lender_id, amount}`.

- [ ] **Step 1: Write the failing tests**

Append to `backend/apps/fund/tests_custodial.py`:

```python
from rest_framework.test import APIClient


class SeniorRedeemTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.pool = _pool()
        XrplWallet.objects.create(label="issuer", address="rIssuer", seed="sIssuer")
        XrplWallet.objects.create(label="custodian", address="rCustodian", seed="sCustodian")
        self.lender = Lender.objects.create(name="JPMorgan", address="rCustodian", deposited=Decimal("100000.00"))

    def test_redeem_withdraws_via_custodian_and_decrements(self):
        with mock.patch.object(fsvc.xrpl, "vault_withdraw", return_value=_ok("WD1")) as wd, \
             mock.patch.object(fsvc.xrpl, "send_iou", return_value=_ok()):
            r = self.client.post("/api/fund/senior/redeem/",
                                 {"lender_id": self.lender.id, "amount": "40000"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(wd.call_args.args[0], "sCustodian")     # custodian withdraws
        self.lender.refresh_from_db()
        self.assertEqual(self.lender.deposited, Decimal("60000.00"))
        self.assertEqual(r.json()["redeemed"], "40000.00")

    def test_redeem_more_than_held_is_400(self):
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": self.lender.id, "amount": "999999"}, format="json")
        self.assertEqual(r.status_code, 400, r.content)

    def test_redeem_unknown_lender_is_404(self):
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": 99999, "amount": "10"}, format="json")
        self.assertEqual(r.status_code, 404, r.content)

    def test_redeem_non_positive_is_400(self):
        r = self.client.post("/api/fund/senior/redeem/",
                             {"lender_id": self.lender.id, "amount": "0"}, format="json")
        self.assertEqual(r.status_code, 400, r.content)

    def test_failed_withdraw_is_502(self):
        bad = mock.Mock(validated=False, engine_result="tecNO_LINE", tx_hash="")
        with mock.patch.object(fsvc.xrpl, "vault_withdraw", return_value=bad):
            r = self.client.post("/api/fund/senior/redeem/",
                                 {"lender_id": self.lender.id, "amount": "10000"}, format="json")
        self.assertEqual(r.status_code, 502, r.content)
```

- [ ] **Step 2: Run — expect FAIL**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.SeniorRedeemTest -v2`
Expected: FAIL — the route `/api/fund/senior/redeem/` does not exist (404 on every case / NoReverseMatch).

- [ ] **Step 3: Add the `senior_redeem` service**

In `backend/apps/fund/services.py` add:

```python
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
    if amt > lender.deposited:
        raise ValueError("amount exceeds the investor's senior balance")

    wd = xrpl.vault_withdraw(custodian.seed, pool.lending_pool.vault_id, usd, issuer.address, str(amt))
    if not wd.validated or wd.engine_result != "tesSUCCESS":
        raise FundError(f"Vault withdraw not settled: {wd.engine_result}")
    xrpl.send_iou(custodian.seed, issuer.address, usd, issuer.address, str(amt))  # RLUSD→fiat (best-effort)

    lender.deposited = (lender.deposited - amt).quantize(_C)
    lender.save(update_fields=["deposited"])
    return {"tranche": "senior", "lender_id": lender.id, "redeemed": str(amt),
            "remaining": str(lender.deposited), "tx_hash": wd.tx_hash}
```

- [ ] **Step 4: Add the view + tighten `_amount`**

In `backend/apps/fund/views.py`:

1. Ensure `Lender` is importable — it already imports `from apps.xrpl_gateway.models import Lender`.
2. Tighten `_amount` to reject non-positive amounts (add the `<= 0` check):

```python
def _amount(request) -> Decimal:
    try:
        amt = Decimal(str(request.data.get("amount"))).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError):
        raise ValueError("amount must be a number")
    if amt <= 0:
        raise ValueError("amount must be positive")
    return amt
```

3. In the existing `senior_deposit` and `junior_deposit` views, add a `FundError`→502 branch BEFORE the generic `except Exception` (so a settlement failure is a 502, not a 503). Example for `senior_deposit` (apply the same to `junior_deposit`):

```python
    try:
        result = services.senior_deposit(pool, name, amount)
    except services.FundError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except Exception as exc:
        return Response({"detail": f"Senior deposit failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
```

4. Add the redeem view (place after `senior_deposit`):

```python
@api_view(["POST"])
def senior_redeem(request):
    pool = StructuredPool.current()
    if not pool:
        return Response({"detail": "Not seeded."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    lender = Lender.objects.filter(id=request.data.get("lender_id")).first()
    if not lender:
        return Response({"detail": "Senior investor not found."}, status=status.HTTP_404_NOT_FOUND)
    try:
        amount = _amount(request)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    try:
        result = services.senior_redeem(pool, lender, amount)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except services.FundError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except Exception as exc:
        return Response({"detail": f"Senior redeem failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    result["explorer_url"] = _tx_url(result.get("tx_hash", ""))
    return Response({**result, "stack": _stack(pool)})
```

- [ ] **Step 5: Add the route**

In `backend/apps/fund/urls.py`, add after the senior-deposit path:

```python
    path("fund/senior/redeem/", views.senior_redeem, name="fund-senior-redeem"),
```

- [ ] **Step 6: Run — expect PASS**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund.tests_custodial.SeniorRedeemTest -v2`
Expected: PASS (all 5 cases).

- [ ] **Step 7: Run the whole fund suite (no regressions)**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund -v1`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/apps/fund/services.py backend/apps/fund/views.py backend/apps/fund/urls.py backend/apps/fund/tests_custodial.py
git commit -m "feat(fund): senior redemption (custodial fiat-out)"
```

---

### Task 5: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Full fund app suite**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.fund -v1`
Expected: PASS — all custodial + existing fund tests green.

- [ ] **Step 2: Sanity-check the existing deposit endpoints still import/route**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py check`
Expected: `System check identified no issues`.
