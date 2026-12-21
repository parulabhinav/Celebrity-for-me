import type { paths, components } from './types/api';

export type ApiPaths = paths;
export type ApiComponents = components;

export interface ApiErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: {
    requestId?: string;
    timestamp?: string;
    [key: string]: unknown;
  };
}

export interface PaginatedEnvelope<T> {
  success: true;
  data: T[];
  meta: {
    requestId?: string;
    timestamp?: string;
    pagination: {
      page: number;
      limit: number;
      totalItems: number;
      totalPages: number;
    };
  };
}

export interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
  };
}

export type ApiEnvelope<T> = SuccessEnvelope<T> | ErrorEnvelope;

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: ApiErrorDetail[];
  requestId?: string;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
  }
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') || 'http://localhost:3000';

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

// Per-app token storage namespace so logging into one app never leaks or overrides another
const APP_STORAGE_KEY = (process.env.NEXT_PUBLIC_APP_KEY || 'default')
  .toLowerCase()
  .replace(/[^a-z0-9_-]/g, '_');

const ACCESS_TOKEN_KEY = `cfm_${APP_STORAGE_KEY}_access_token`;
const REFRESH_TOKEN_KEY = `cfm_${APP_STORAGE_KEY}_refresh_token`;

type AuthFailureListener = () => void;
const authFailureListeners = new Set<AuthFailureListener>();

export function onAuthSessionExpired(listener: AuthFailureListener): () => void {
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

function notifySessionExpired(): void {
  authFailureListeners.forEach((listener) => listener());
}

export function getTokenStorageKeys(): { accessKey: string; refreshKey: string } {
  return { accessKey: ACCESS_TOKEN_KEY, refreshKey: REFRESH_TOKEN_KEY };
}

export function getStoredTokens(): { accessToken: string | null; refreshToken: string | null } {
  if (typeof window === 'undefined') {
    return { accessToken: null, refreshToken: null };
  }
  return {
    accessToken: window.localStorage.getItem(ACCESS_TOKEN_KEY),
    refreshToken: window.localStorage.getItem(REFRESH_TOKEN_KEY),
  };
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
}

interface RefreshResponsePayload {
  accessToken: string;
  refreshToken: string;
  tokenType?: string;
  expiresIn?: string;
}

let inFlightRefresh: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const { refreshToken } = getStoredTokens();
  if (!refreshToken) {
    return null;
  }

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/token/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) {
        clearStoredTokens();
        notifySessionExpired();
        return null;
      }

      const payload = (await response.json()) as ApiEnvelope<RefreshResponsePayload>;
      if (!payload.success || !payload.data?.accessToken || !payload.data?.refreshToken) {
        clearStoredTokens();
        notifySessionExpired();
        return null;
      }

      setStoredTokens(payload.data.accessToken, payload.data.refreshToken);
      return payload.data.accessToken;
    } catch {
      clearStoredTokens();
      notifySessionExpired();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuth?: boolean;
  /** Internal flag to prevent infinite 401 retry loops */
  _isRetry?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<SuccessEnvelope<T>> {
  const { body, skipAuth = false, _isRetry = false, headers: customHeaders, ...init } = options;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const headers = new Headers(customHeaders);
  if (body !== undefined && !(body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const { accessToken } = getStoredTokens();
    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    });
  } catch {
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: `Unable to reach API server (${API_BASE_URL}). Make sure the backend server is running.`,
    });
  }

  if (
    response.status === 401 &&
    !skipAuth &&
    !_isRetry &&
    !normalizedPath.includes('/auth/token/refresh') &&
    !normalizedPath.includes('/auth/login')
  ) {
    const newAccessToken = await refreshAccessToken();
    if (newAccessToken) {
      return apiRequest<T>(path, {
        ...options,
        _isRetry: true,
      });
    }
  }

  let parsed: ApiEnvelope<T> | null = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    parsed = (await response.json()) as ApiEnvelope<T>;
  }

  if (!response.ok) {
    if (parsed && !parsed.success) {
      throw new ApiClientError({
        status: response.status,
        code: parsed.error.code,
        message: parsed.error.message,
        details: parsed.error.details,
        requestId: parsed.error.requestId,
      });
    }

    throw new ApiClientError({
      status: response.status,
      code: 'HTTP_ERROR',
      message: `Request failed with status ${response.status}`,
    });
  }

  if (!parsed || !parsed.success) {
    throw new ApiClientError({
      status: response.status,
      code: parsed && !parsed.success ? parsed.error.code : 'INVALID_ENVELOPE',
      message:
        parsed && !parsed.success
          ? parsed.error.message
          : 'Unexpected response envelope from server',
    });
  }

  return parsed;
}

export const apiClient = {
  get: <T>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),

  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'POST', body }),

  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'PATCH', body }),

  delete: <T>(path: string, options?: Omit<ApiRequestOptions, 'method'>) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};
