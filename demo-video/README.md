# zetlar demo videos (Remotion)

Three videos (1920×1080, 30fps), each full-bleed:

- **`Presentation`** → `out/presentation.mp4` — the **whole pitch deck animated, exactly
  2:30**. All 17 slides from `Zetlar_Deck__visual_.pdf` (rendered to `public/deck/`),
  with Ken Burns motion, cross-dissolves and a progress bar. Core slides 1–10 get full
  time; appendix 11–17 run as a faster proof montage. Re-render the slide PNGs from a new
  PDF with the fitz snippet in git history (or ask).


- **`LadderExplainer`** → `out/ladder-explainer.mp4` — the tranched-yield "ladder"
  deep-dive, full-screen diagrams: title → reframe (tower vs ladder) → capital stack
  → lend/borrow flow → waterfall → recycling cycle (compounding) → risk tail. The
  numbers are the real config from `backend/apps/fund/engine.py` (PR #59).
- **`AppDemo`** → `out/app-demo.mp4` — the application: `{ Z }` brand → **rendered
  website** (real screenshots of Overview, the AI agent + saved on-chain
  transactions, an invoice's on-chain rails, each in a browser frame) → a **real
  agentic XLS-66 LoanSet** validated on Devnet.

Written walkthroughs: [`../SENIOR_JUNIOR_FRAMEWORK.md`](../SENIOR_JUNIOR_FRAMEWORK.md)
(the tranche framework) and [`../LADDER_PROTOCOL_EXPLAINED.md`](../LADDER_PROTOCOL_EXPLAINED.md)
(the full engine/on-chain mechanics).

## Run

```bash
cd demo-video
npm install
npm run dev                                       # Remotion Studio (pick a composition)
npx remotion render LadderExplainer out/ladder-explainer.mp4
npx remotion render AppDemo         out/app-demo.mp4
```

## Real on-chain transaction

`AppDemo` closes on a real, validated **XLS-66 LoanSet** on XRPL **Devnet**
(`public/loanset-devnet.png` — tx `17B789BF…1137922`, $182,457 principal, 10%, ledger
2,999,603). An earlier Testnet RLUSD payment helper remains at
`../backend/scripts/demo_onchain.py` (writes `public/onchain.json`).

## Rendered-website screenshots

Real pages captured headlessly into `public/shots/` by `capture.mjs`. To refresh:

1. Backend: `cd ../backend && python3 manage.py migrate && python3 scripts/seed_demo_offline.py && python3 manage.py runserver 8000`
   (offline seed — invoices + agent decisions, reuses real Testnet hashes, no Devnet).
2. Frontend: create `../frontend/.env.local` with `VITE_API_BASE_URL=http://localhost:8000/api`
   and `VITE_XRPL_EXPLORER=https://testnet.xrpl.org`, then `npm run dev` (needs Node ≥20.19).
3. `node capture.mjs` (uses the cached Chromium; override the binary with `CHROME_PATH`).

## Structure

```
src/
  Main.tsx              full ZetlarDemo timeline
  scenes/
    Title.tsx           { Z } brand
    Web.tsx             browser-framed real screenshots (overview / agent / invoice)
    OnChain.tsx         real explorer proof
  ladder/
    Ladder.tsx          composes the 6 ladder scenes
    Reframe / Stack / Flow / Waterfall / Cycle / Tail
  components/  Logo.tsx (the { Z } mark), BrowserFrame.tsx
  ui.tsx, theme.ts
```
