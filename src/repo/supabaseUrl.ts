// Turns whatever was pasted into VITE_SUPABASE_URL into the bare Project URL that
// supabase-js expects (https://<ref>.supabase.co). supabase-js appends /rest/v1 itself, so a
// pasted "Data API" URL ending in /rest/v1 would otherwise call /rest/v1/rest/v1/rpc/... and
// fail with "Invalid path specified in request URL".

export type SupabaseUrlResult = { ok: true; url: string } | { ok: false; error: string };

const EXAMPLE = 'https://abcdefghijkl.supabase.co';

export function normalizeSupabaseUrl(raw: string): SupabaseUrlResult {
  let value = raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  value = value.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '').replace(/\/+$/, '');

  const bad = (why: string): SupabaseUrlResult => ({
    ok: false,
    error:
      `VITE_SUPABASE_URL is not a Supabase Project URL (${why}). ` +
      `Set it to the bare Project URL, like ${EXAMPLE}, with no /rest/v1 or other path. ` +
      `It was: "${raw}".`,
  });

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return bad('not a valid URL');
  }
  const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
    return bad('it must start with https://');
  }
  if (parsed.username || parsed.password) return bad('it must not contain a user name or password');
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) return bad('it has an extra path or query');
  return { ok: true, url: parsed.origin };
}
