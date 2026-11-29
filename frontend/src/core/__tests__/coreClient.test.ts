/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  apiRequest,
  ApiClientError,
  buildQuery,
  onSessionExpired,
  tokenStorage,
} from '../api/apiClient.ts';
import {
  formatTenantStatusLabel,
  normalizeTenantStatus,
  normalizeTenantType,
  resolveExperienceForUser,
  toTenantStatusCode,
  toTenantTypeCode,
} from '../auth/authTypes.ts';
import {
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
} from '../permissions/permissions.ts';

function setTestBaseUrl(url: string) {
  (globalThis as unknown as { __ECLINIC_TEST_API_BASE_URL__?: string }).__ECLINIC_TEST_API_BASE_URL__ = url;
}

test('authTypes normalize numeric and string TenantType / TenantStatus variants', () => {
  assert.equal(normalizeTenantType(0), 'Platform');
  assert.equal(normalizeTenantType('1'), 'Pharmacy');
  assert.equal(normalizeTenantType('pharmaceutical'), 'Pharmaceutical');
  assert.equal(toTenantTypeCode('Pharmacy'), 1);

  assert.equal(normalizeTenantStatus(0), 'PendingSetup');
  assert.equal(normalizeTenantStatus('1'), 'Active');
  assert.equal(normalizeTenantStatus('Suspended'), 'Suspended');
  assert.equal(normalizeTenantStatus(3), 'Deactivated');
  assert.equal(toTenantStatusCode('Active'), 1);
  assert.equal(formatTenantStatusLabel(0), 'Pending Setup');
});

test('resolveExperienceForUser routes strictly by claims and never defaults to dashboard', () => {
  assert.equal(resolveExperienceForUser(null), 'login');
  assert.equal(
    resolveExperienceForUser({ tenantType: 'Platform', tenantId: null, roles: ['SuperAdmin'] }),
    'super_admin'
  );
  assert.equal(
    resolveExperienceForUser({ tenantType: 1, tenantId: 't-1', roles: ['PharmacyAdmin'] }),
    'pharmacy_admin'
  );
  assert.equal(
    resolveExperienceForUser({ tenantType: 2, tenantId: 't-2', roles: ['PharmaceuticalAdmin'] }),
    'pharmaceutical_admin'
  );
});

test('permission helpers enforce exact RBAC checks', () => {
  const granted = [PERMISSIONS.SALES_CREATE, PERMISSIONS.LABORATORY_READ];
  assert.equal(hasPermission(granted, PERMISSIONS.SALES_CREATE), true);
  assert.equal(hasPermission(granted, PERMISSIONS.LABORATORY_MANAGE), false);
  assert.equal(hasAnyPermission(granted, [PERMISSIONS.FINANCE_READ, PERMISSIONS.SALES_CREATE]), true);
  assert.equal(hasAllPermissions(granted, [PERMISSIONS.SALES_CREATE, PERMISSIONS.LABORATORY_READ]), true);
  assert.equal(hasAllPermissions(granted, [PERMISSIONS.SALES_CREATE, PERMISSIONS.FINANCE_READ]), false);
});

test('buildQuery omits empty/nullish params', () => {
  const qs = buildQuery({ page: 1, search: '', status: undefined, type: 'Pharmacy', active: false });
  assert.equal(qs, '?page=1&type=Pharmacy&active=false');
});

test('apiRequest single-flight 401 refresh deduplicates concurrent refresh calls and retries cleanly', async () => {
  setTestBaseUrl('https://api.test.local');
  tokenStorage.setSession({
    accessToken: 'expired-jwt',
    refreshToken: 'valid-refresh-1',
    accessTokenExpiresAtUtc: new Date().toISOString(),
    refreshTokenExpiresAtUtc: new Date(Date.now() + 60_000).toISOString(),
    mustChangePassword: false,
    user: {
      id: 'u-1',
      email: 'ops@client.local',
      fullName: 'Real Operator',
      tenantId: 't-1',
      tenantType: 'Pharmacy',
      isActive: true,
      mustChangePassword: false,
      roles: ['PharmacyAdmin'],
      permissions: [PERMISSIONS.PRODUCTS_READ],
      createdAtUtc: new Date().toISOString(),
      lastLoginAtUtc: null,
    },
  });

  let refreshCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/identity/auth/refresh')) {
      refreshCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            accessToken: 'fresh-jwt',
            refreshToken: 'valid-refresh-2',
            accessTokenExpiresAtUtc: new Date(Date.now() + 60_000).toISOString(),
            refreshTokenExpiresAtUtc: new Date(Date.now() + 120_000).toISOString(),
            mustChangePassword: false,
            user: tokenStorage.getStoredUser(),
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = new Headers(init?.headers).get('Authorization');
    if (authHeader === 'Bearer expired-jwt') {
      return new Response(JSON.stringify({ title: 'Unauthorized', detail: 'Expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (authHeader === 'Bearer fresh-jwt') {
      return new Response(JSON.stringify({ success: true, data: { ok: true, path: url } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(null, { status: 403 });
  }) as typeof fetch;

  try {
    const [a, b] = await Promise.all([
      apiRequest<{ ok: boolean; path: string }>('/api/products'),
      apiRequest<{ ok: boolean; path: string }>('/api/inventory/batches'),
    ]);

    assert.equal(refreshCalls, 1);
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(tokenStorage.getAccessToken(), 'fresh-jwt');
    assert.equal(tokenStorage.getRefreshToken(), 'valid-refresh-2');
  } finally {
    globalThis.fetch = originalFetch;
    tokenStorage.clear();
  }
});

test('apiRequest triggers onSessionExpired and throws ApiClientError on failed refresh + parses RFC7807 validation problems', async () => {
  setTestBaseUrl('https://api.test.local');
  tokenStorage.setSession({
    accessToken: 'expired-jwt',
    refreshToken: 'revoked-refresh',
    accessTokenExpiresAtUtc: new Date().toISOString(),
    refreshTokenExpiresAtUtc: new Date().toISOString(),
    mustChangePassword: false,
    user: {
      id: 'u-1',
      email: 'ops@client.local',
      fullName: 'Real Operator',
      tenantId: 't-1',
      tenantType: 'Pharmacy',
      isActive: true,
      mustChangePassword: false,
      roles: ['PharmacyAdmin'],
      permissions: [],
      createdAtUtc: new Date().toISOString(),
      lastLoginAtUtc: null,
    },
  });

  let expiredEvents = 0;
  const unsubscribe = onSessionExpired(() => {
    expiredEvents += 1;
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/identity/auth/refresh')) {
      return new Response(JSON.stringify({ detail: 'Refresh token revoked' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.endsWith('/api/sales')) {
      return new Response(
        JSON.stringify({
          title: 'Validation Failed',
          errors: { Quantity: ['Quantity must be greater than zero.'] },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ title: 'Unauthorized', detail: 'Token expired' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => apiRequest('/api/products'),
      (err: unknown) => err instanceof ApiClientError && err.status === 401
    );
    assert.equal(expiredEvents, 1);
    assert.equal(tokenStorage.getAccessToken(), null);

    await assert.rejects(
      () => apiRequest('/api/sales', { method: 'POST', skipAuth: true }),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 400 &&
        err.message.includes('Quantity must be greater than zero.')
    );
  } finally {
    unsubscribe();
    globalThis.fetch = originalFetch;
    tokenStorage.clear();
  }
});
