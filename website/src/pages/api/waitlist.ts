import type { APIRoute } from 'astro';

// On-demand (not prerendered) so it runs as a Vercel function.
export const prerender = false;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function env(key: string): string | undefined {
  // Runtime (Vercel function) prefers process.env; fall back to build-time.
  return (
    (typeof process !== 'undefined' ? process.env?.[key] : undefined) ??
    (import.meta.env as Record<string, string | undefined>)[key]
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const POST: APIRoute = async ({ request }) => {
  let payload: { email?: string; lang?: string; source?: string };
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }

  const email = (payload.email ?? '').trim().toLowerCase();
  const lang = payload.lang === 'es' ? 'es' : 'en';
  const source = String(payload.source ?? 'site').slice(0, 40);

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return json({ ok: false, error: 'invalid_email' }, 422);
  }

  const url = env('SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');

  // Graceful fallback: with no Supabase configured we still accept the lead.
  if (!url || !key) {
    console.log(`[waitlist] (unpersisted) ${email} lang=${lang} source=${source}`);
    return json({ ok: true, persisted: false });
  }

  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/waitlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: 'return=minimal,resolution=merge-duplicates',
      },
      body: JSON.stringify([{ email, lang, source }]),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error(`[waitlist] supabase ${res.status}: ${detail}`);
      // Still return ok so the user isn't blocked by our backend.
      return json({ ok: true, persisted: false });
    }
    return json({ ok: true, persisted: true });
  } catch (err) {
    console.error('[waitlist] network error', err);
    return json({ ok: true, persisted: false });
  }
};

// Friendly response for accidental GETs.
export const GET: APIRoute = () =>
  json({ ok: false, error: 'method_not_allowed' }, 405);
