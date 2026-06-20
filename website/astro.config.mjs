// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

// Static-first with on-demand API routes (the waitlist endpoint opts out of
// prerendering via `export const prerender = false`). The Vercel adapter makes
// that hybrid behaviour work in production.
export default defineConfig({
  site: 'https://zetlar.vercel.app',
  output: 'static',
  adapter: vercel(),
  vite: {
    plugins: [tailwindcss()],
  },
});
