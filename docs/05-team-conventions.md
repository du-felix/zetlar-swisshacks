# 05 · Team Conventions

Lightweight rules so 5 people don't step on each other. Optimized for a weekend,
not for a 5-year codebase.

## Git workflow — staging → main promotion

Two long-lived branches:

- **`staging`** — the integration branch and the **default** branch. **ALL work
  lands here.** It's what we build on and demo/test from.
- **`main`** — the stable/production branch. **Only updated by promoting
  `staging`** via a PR `staging` → `main`. **Never commit to `main` directly.**

```
feature branch ──PR──▶ staging ──PR (= promotion)──▶ main
```

Day-to-day:

1. Branch off **`staging`**:
   `git checkout staging && git pull && git checkout -b feat/<area>-<short>`
   (e.g. `feat/escrow-create`, `fix/cors`, `chore/docs`).
2. Merge into **`staging`** — open a PR into `staging`, or push straight to
   `staging` for tiny changes (speed over ceremony at a hackathon). Keep
   `staging` green.
3. **Promotion:** when `staging` is demo-stable, open a PR **`staging` → `main`**
   and merge it. That is the *only* way `main` moves.

Rules:
- **Never push to `main` directly** — promote via PR.
- Rebase/merge **`staging`** (not `main`) into your feature branch before a PR.
- Commit messages: imperative and scoped — `feat(xrpl): add escrow create endpoint`.
- Small PRs, fast reviews — a thumbs-up + green build is enough. Merge, don't bikeshed.

How to promote (CLI):
```bash
gh pr create --base main --head staging --title "Promote staging → main" --fill
gh pr merge --merge --delete-branch=false   # or merge in the GitHub UI
```

> **Enforcement status:** `staging` is the GitHub **default** branch, so PRs and
> fresh clones target it automatically. *Hard* protection on `main` (blocking
> direct pushes at the server) needs a **public repo or GitHub Pro** — GitHub
> refuses branch-protection/rulesets on a free private repo. Until then, the
> "promote-only" rule for `main` is enforced **by team agreement**. The repo must
> be public for submission anyway ([08](08-challenge-brief.md)); once it's public,
> protection can be switched on in one step.

## Code style

- **Backend:** keep all `xrpl-py` calls inside `apps/xrpl_gateway/services.py`.
  Views stay thin. Business state goes through Django models, not ad-hoc dicts.
  Format with `ruff format` / `black` if installed; don't block on it.
- **Frontend:** all backend calls go through `src/lib/api.ts` (typed). All direct
  ledger reads through `src/lib/xrpl.ts`. Run `npm run build` before pushing — it
  type-checks. Don't fight ESLint at 2am; fix or disable the line.
- Prefer boring, readable code. No premature abstraction. The reviewer should
  understand a PR in under a minute.

## Environment & secrets

- **Never commit `.env`** (only `.env.example`). `.gitignore` already enforces this.
- **Never commit a wallet seed** (`s…`) or paste one in chat/screen-share — even
  Testnet, to build the habit. See [07-security.md](07-security.md).
- New config = add to **both** the real `.env` and the committed `.env.example`
  so teammates know it exists.
- Keep everyone on the **same XRPL network** (Testnet) so addresses/balances
  match across machines.

## Suggested ownership (5 devs)

Adapt to your team, but avoid two people editing the same file for hours.

| Role | Owns | Files |
| ---- | ---- | ----- |
| **XRPL/backend** | Ledger integration: escrow, RLUSD, payments | `apps/xrpl_gateway/` |
| **API/data** | Models, serializers, business logic | `apps/invoices/`, `config/` |
| **Frontend lead** | Dashboard, flows, state | `frontend/src/` |
| **Frontend/design** | UI polish, the demo screen, explorer links | `frontend/src/components/`, CSS |
| **PM/integration** | Demo script, pitch, glue, keeps `main` green | `docs/04-product.md`, testing the loop |

Pair the XRPL dev with the frontend lead early to lock the API shape in
`src/lib/api.ts` ↔ `xrpl_gateway/views.py` — that contract is the seam everyone
else builds against.

## Definition of done (hackathon edition)

A feature is "done" when:
1. It runs on `main` without breaking the demo loop.
2. The happy path works live on Testnet (don't worry about every edge case).
3. If it touches money movement, you've seen it succeed on the **explorer** once.

## Time-saving rules

- **Testnet only.** No real funds, ever. Faucet is free and instant.
- Don't build auth/multi-tenant unless the demo needs it. It rarely does.
- When stuck on an XRPL call >20 min, check [06-recipes](06-xrpl-recipes.md) and
  the [xrpl.org docs](https://xrpl.org), then ask the team — someone's likely hit it.
- Cut scope before cutting sleep. One flow that works > three that half-work.
