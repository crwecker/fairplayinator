import { describe, expect, it } from 'vitest';
import { cleanSupabaseKey, normalizeSupabaseUrl } from './supabaseUrl';

const BARE = 'https://abcdefghijkl.supabase.co';

describe('normalizeSupabaseUrl', () => {
  it.each([
    BARE,
    `${BARE}/`,
    `${BARE}//`,
    `${BARE}/rest/v1`,
    `${BARE}/rest/v1/`,
    `${BARE}/REST/V1/`,
    `  ${BARE}/rest/v1/  `,
    `"${BARE}/rest/v1/"`,
  ])('accepts %j as the bare project URL', (raw) => {
    expect(normalizeSupabaseUrl(raw)).toEqual({ ok: true, url: BARE });
  });

  it('allows a local http Supabase for development', () => {
    expect(normalizeSupabaseUrl('http://127.0.0.1:54321/rest/v1/')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:54321',
    });
  });

  it.each(['http://[::1]:54321', 'http://192.168.1.20:54321/rest/v1/', 'http://host.docker.internal:54321'])(
    'allows plain http for local or LAN Supabase: %j',
    (raw) => {
      expect(normalizeSupabaseUrl(raw).ok).toBe(true);
    },
  );

  it('hides an API key pasted into the URL field', () => {
    const key = 'sb_secret_abcdefghijklmnopqrstuvwxyz';
    const result = normalizeSupabaseUrl(key);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('looks like an API key');
      expect(result.error).not.toContain(key);
    }
    const jwt = normalizeSupabaseUrl('eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig');
    expect(!jwt.ok && jwt.error.includes('eyJyb2xl')).toBe(false);
  });

  it('cleans a pasted key', () => {
    expect(cleanSupabaseKey('  "sb_publishable_abc"\n')).toBe('sb_publishable_abc');
  });

  it.each([
    ['abcdefghijkl.supabase.co', 'not a valid URL'],
    ['http://abcdefghijkl.supabase.co', 'https://'],
    [`${BARE}/rest/v1/rpc`, 'extra path'],
    [`${BARE}/auth/v1`, 'extra path'],
    [`${BARE}/?x=1`, 'extra path'],
    ['https://user:pw@abcdefghijkl.supabase.co', 'user name or password'],
  ])('rejects %j with a clear message', (raw, why) => {
    const result = normalizeSupabaseUrl(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain(why);
      expect(result.error).toContain('bare Project URL');
      expect(result.error).toContain(raw);
    }
  });
});
