// Turns whatever was pasted into VITE_SUPABASE_URL into the bare Project URL that
// supabase-js expects (https://<ref>.supabase.co). supabase-js appends /rest/v1 itself, so a
// pasted "Data API" URL ending in /rest/v1 would otherwise call /rest/v1/rest/v1/rpc/... and
// fail with "Invalid path specified in request URL".

export type SupabaseUrlResult = { ok: true; url: string } | { ok: false; error: string };

const EXAMPLE = 'https://abcdefghijkl.supabase.co';

export function normalizeSupabaseUrl(raw: string): SupabaseUrlResult {
  let value = raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  value = value.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '').replace(/\/+$/, '');

  const bad = (why: string, shown = `"${raw}"`): SupabaseUrlResult => ({
    ok: false,
    error:
      `VITE_SUPABASE_URL is not a Supabase Project URL (${why}). ` +
      `Set it to the bare Project URL, like ${EXAMPLE}, with no /rest/v1 or other path. ` +
      `It was: ${shown}.`,
  });

  // An API key pasted into the URL field: never echo it in full (it may be the secret key).
  if (/^(eyJ|sb_)/.test(value)) {
    return bad('this looks like an API key, not a URL', `${value.slice(0, 8)}… (hidden)`);
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return bad('not a valid URL');
  }
  // Hosted projects need https; plain http is fine for a local or LAN Supabase in development.
  const hosted = parsed.hostname.endsWith('.supabase.co');
  if (parsed.protocol !== 'https:' && (hosted || parsed.protocol !== 'http:')) {
    return bad('it must start with https://');
  }
  if (parsed.username || parsed.password) return bad('it must not contain a user name or password');
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) return bad('it has an extra path or query');
  return { ok: true, url: parsed.origin };
}

/** Trims whitespace and surrounding quotes from a pasted key. */
export function cleanSupabaseKey(raw: string): string {
  return raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}
