// Centralized API & WebSocket configuration + authenticated fetch helper

const rawApiRoot = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const rawWsBase = (import.meta.env.VITE_WS_URL || rawApiRoot.replace(/^http/i, 'ws')).replace(/\/+$/, '');

export const API_ROOT = rawApiRoot;
export const API_BASE = `${rawApiRoot}/api`;
export const WS_BASE = rawWsBase;

export function getAccessToken() {
  return localStorage.getItem('access_token') || '';
}

export function clearAuthSession() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('username');
  localStorage.removeItem('role');
}

export function buildApiUrl(pathOrUrl) {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${API_ROOT}${normalizedPath}`;
}

export function buildWsUrl(path = '/ws/simulation') {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${WS_BASE}${normalizedPath}`;
}

export async function authFetch(pathOrUrl, options = {}) {
  const token = getAccessToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(buildApiUrl(pathOrUrl), {
    ...options,
    headers,
  });
  return response;
}
