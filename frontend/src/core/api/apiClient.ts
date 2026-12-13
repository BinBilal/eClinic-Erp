import { ApiEnvelope, AuthResponseDto, AuthUserDto } from '../auth/authTypes';

const ACCESS_TOKEN_KEY = 'eclinic_access_token';
const REFRESH_TOKEN_KEY = 'eclinic_refresh_token';
const USER_PROFILE_KEY = 'eclinic_auth_user';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly validationErrors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    code?: string,
    validationErrors?: Record<string, string[]>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.validationErrors = validationErrors;
  }
}

export { ApiClientError as ApiError };

export function getApiBaseUrl(): string {
  const envBase =
    (typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_API_BASE_URL
      : undefined) ??
    (globalThis as unknown as { __ECLINIC_TEST_API_BASE_URL__?: string })
      ?.__ECLINIC_TEST_API_BASE_URL__ ??
    '';
  return envBase.trim().replace(/\/+$/, '');
}

const memoryStorage = new Map<string, string>();

function getStore(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
  };
}

export const tokenStorage = {
  getAccessToken: (): string | null => getStore().getItem(ACCESS_TOKEN_KEY),
  getRefreshToken: (): string | null => getStore().getItem(REFRESH_TOKEN_KEY),
  getStoredUser: (): AuthUserDto | null => {
    const raw = getStore().getItem(USER_PROFILE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthUserDto;
    } catch {
      return null;
    }
  },
  setSession: (auth: AuthResponseDto) => {
    const store = getStore();
    store.setItem(ACCESS_TOKEN_KEY, auth.accessToken);
    store.setItem(REFRESH_TOKEN_KEY, auth.refreshToken);
    if (auth.user) {
      store.setItem(USER_PROFILE_KEY, JSON.stringify(auth.user));
    }
  },
  setStoredUser: (user: AuthUserDto) => {
    getStore().setItem(USER_PROFILE_KEY, JSON.stringify(user));
  },
  clear: () => {
    const store = getStore();
    store.removeItem(ACCESS_TOKEN_KEY);
    store.removeItem(REFRESH_TOKEN_KEY);
    store.removeItem(USER_PROFILE_KEY);
  },
};

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired() {
  sessionExpiredListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener exceptions
    }
  });
}

let inFlightRefreshPromise: Promise<string | null> | null = null;

async function performRefreshSession(baseUrl: string): Promise<string | null> {
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken || !baseUrl) {
    tokenStorage.clear();
    notifySessionExpired();
    return null;
  }

  try {
    const res = await fetch(`${baseUrl}/api/identity/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      tokenStorage.clear();
      notifySessionExpired();
      return null;
    }

    const body = (await res.json()) as ApiEnvelope<AuthResponseDto>;
    if (!body.success || !body.data) {
      tokenStorage.clear();
      notifySessionExpired();
      return null;
    }

    tokenStorage.setSession(body.data);
    return body.data.accessToken;
  } catch {
    tokenStorage.clear();
    notifySessionExpired();
    return null;
  }
}

export async function refreshAccessTokenSingleFlight(baseUrl = getApiBaseUrl()): Promise<string | null> {
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = performRefreshSession(baseUrl).finally(() => {
      inFlightRefreshPromise = null;
    });
  }
  return inFlightRefreshPromise;
}

export function buildQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  let detail = `Request failed (${res.status})`;
  let title: string | undefined;
  let validationErrors: Record<string, string[]> | undefined;

  try {
    const problem = (await res.json()) as {
      detail?: string;
      title?: string;
      message?: string;
      errors?: Record<string, string[]>;
    };
    title = problem.title;
    validationErrors = problem.errors;
    if (problem.errors && typeof problem.errors === 'object') {
      const firstErrors = Object.values(problem.errors).flat().filter(Boolean);
      if (firstErrors.length > 0) {
        detail = firstErrors.join(' ');
      }
    }
    if (problem.detail) {
      detail = problem.detail;
    } else if (problem.message) {
      detail = problem.message;
    }
  } catch {
    // Ignore parse error on empty/non-JSON response body
  }

  return new ApiClientError(detail, res.status, title, validationErrors);
}

export interface ApiRequestOptions extends RequestInit {
  skipAuth?: boolean;
  retryOnUnauthorized?: boolean;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { skipAuth = false, retryOnUnauthorized = true, ...init } = options;
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new ApiClientError(
      'Backend API base URL is not configured (VITE_API_BASE_URL).',
      503,
      'api.unconfigured'
    );
  }

  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (!headers.has('Content-Type') && init.body && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = tokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, { ...init, headers });
  } catch {
    throw new ApiClientError(
      'Unable to connect to the server. Please try again later.',
      0,
      'api.network_error'
    );
  }

  if (res.status === 401 && retryOnUnauthorized && !skipAuth) {
    const newAccessToken = await refreshAccessTokenSingleFlight(baseUrl);
    if (newAccessToken) {
      return apiRequest<T>(path, { ...options, retryOnUnauthorized: false });
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const payload = (await res.json()) as ApiEnvelope<T>;
  if (payload && typeof payload === 'object' && 'success' in payload && 'data' in payload) {
    if (!payload.success) {
      throw new ApiClientError(payload.message || 'Request was rejected by the server.', res.status);
    }
    return payload.data as T;
  }

  return payload as unknown as T;
}

export async function apiUpload<T>(
  path: string,
  formData: FormData,
  retryOnUnauthorized = true
): Promise<T> {
  return apiRequest<T>(path, {
    method: 'POST',
    body: formData,
    retryOnUnauthorized,
  });
}

export interface DownloadedBlobResult {
  blob: Blob;
  fileName: string;
  contentType: string;
}

function extractFileNameFromDisposition(disposition: string | null, fallbackName: string): string {
  if (!disposition) return fallbackName;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim();
  }
  return fallbackName;
}

export async function apiDownloadBlob(
  path: string,
  fallbackFileName = 'download',
  retryOnUnauthorized = true
): Promise<DownloadedBlobResult> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new ApiClientError(
      'Backend API base URL is not configured (VITE_API_BASE_URL).',
      503,
      'api.unconfigured'
    );
  }

  const headers = new Headers();
  const token = tokenStorage.getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, { method: 'GET', headers });
  } catch {
    throw new ApiClientError(
      'Unable to connect to the server. Please try again later.',
      0,
      'api.network_error'
    );
  }

  if (res.status === 401 && retryOnUnauthorized) {
    const newAccessToken = await refreshAccessTokenSingleFlight(baseUrl);
    if (newAccessToken) {
      return apiDownloadBlob(path, fallbackFileName, false);
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const blob = await res.blob();
  const fileName = extractFileNameFromDisposition(
    res.headers.get('Content-Disposition'),
    fallbackFileName
  );
  const contentType = res.headers.get('Content-Type') || blob.type || 'application/octet-stream';
  return { blob, fileName, contentType };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
