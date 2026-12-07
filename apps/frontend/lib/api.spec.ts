import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './api';

describe('apiFetch', () => {
  const originalLocation = window.location;
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map([['token', 'valid-jwt-token']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    });
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, href: '/admin/dashboard' },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('keeps token and surfaces server message on 403 wrong password', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 403, message: 'Password salah' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      apiFetch('/guests/g1/uncheckin', {
        method: 'POST',
        body: JSON.stringify({ password: 'bad', reason: 'Salah scan' }),
      }),
    ).rejects.toThrow('Password yang Anda masukkan salah.');

    expect(localStorage.getItem('token')).toBe('valid-jwt-token');
    expect(window.location.href).toBe('/admin/dashboard');
  });

  it('clears token and redirects to login on 401 session failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(apiFetch('/guests/stats')).rejects.toThrow(
      'Sesi telah berakhir. Silakan login kembali.',
    );

    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.href).toBe('/admin/login');
  });
});
