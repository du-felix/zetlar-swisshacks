# zetlar — static site

Plain frontend for the **zetlar** marketing page. No framework, no build step,
no backend — just `index.html`, `styles.css`, `app.js`, and a favicon.

## Run it

Open `index.html` directly, or serve the folder:

```bash
cd site
python3 -m http.server 8080   # → http://localhost:8080
```

Any static host works (GitHub Pages, Netlify drop, Vercel, S3, nginx…).

## Edit content

- **One-off text** (hero, headings, footer): English lives in `index.html`; the
  Spanish version is the `data-es="…"` attribute on the same element.
- **Repeating grids** (Why / Settlement rails / FAQ) and form messages: edit the
  `DATA` object at the top of `app.js` (both `en` and `es`).

The language toggle (top-right + footer) swaps everything live and remembers the
choice. EN at load by default.

## Note on the form

This is a static page, so the email form acknowledges client-side only — it does
**not** post anywhere. To capture real leads, point the submit handler in
`app.js` at a form endpoint (Formspree, a serverless function, etc.).
