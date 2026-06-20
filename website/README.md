# zetlar — marketing website

Public, pre-launch marketing site for **zetlar**: instant working capital for
Mexican exporters. Bilingual (EN / ES), single-page, deployed on Vercel.

> This is the public *website*, separate from the XRPL product app in
> `../frontend` and the Django backend in `../backend`.

## Stack

- **Astro 5** (static, with one on-demand API route)
- **Tailwind CSS v4** (via `@tailwindcss/vite`)
- **@astrojs/vercel** adapter
- Self-hosted **Inter** variable font (no external font request)

## Develop

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # type-check + production build → dist/
npm run preview  # serve the production build locally
```

## Content & i18n

All copy lives in **`src/i18n/content.ts`** — one object per locale (`en`, `es`),
identical shape. Edit text there; components read from it. ES is written
natively, not machine-translated.

Routes:

- `/` — English
- `/es/` — Spanish

The language toggle (nav + footer) swaps between them.

## Email capture

The hero and footer forms POST JSON to **`/api/waitlist`** (`src/pages/api/waitlist.ts`).

- If `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set, it inserts into a
  Supabase `waitlist` table (`email`, `lang`, `source`).
- If they're **not** set, it still returns success and logs server-side, so the
  UX never breaks. No localStorage, no fake calls.

Copy `.env.example` → `.env` to configure Supabase locally. On Vercel, set the
same vars in **Project → Settings → Environment Variables**.

Suggested table:

```sql
create table waitlist (
  id bigint generated always as identity primary key,
  email text not null,
  lang text,
  source text,
  created_at timestamptz default now(),
  unique (email)
);
```

## Brand

Wordmark `zetlar` (lowercase) + lightning bolt in a mint circle.
Palette: ink navy `#0A1A2F`, mint `#0BC39A`, coral `#FF7A59` (sparingly), light
`#F4F7FA`, slate body text. Dark hero + footer, light content (sandwich layout).
Tokens are defined in `src/styles/global.css` under `@theme`.
