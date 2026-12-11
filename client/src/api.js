export class ApiError extends Error {
  constructor(status, body) {
    super(`HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

const TOKEN_KEY = 'yep.adminToken';

// A hung request (lost response on venue Wi-Fi) must become a normal failure,
// not a button that stays disabled forever.
export const REQUEST_TIMEOUT_MS = 8000;

async function request(method, url, body, { admin = false, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (admin) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  let data = null;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } catch (err) {
    if (controller.signal.aborted) throw new ApiError(0, { error: 'TIMEOUT' });
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (admin && res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      window.location.assign('/login?next=' + window.location.pathname);
    }
    throw new ApiError(res.status, data);
  }
  return data;
}

export const api = {
  state: () => request('GET', '/api/state'),
  config: () => request('GET', '/api/config'),
  login: (username, password) => request('POST', '/api/login', { username, password }),
  adminState: () => request('GET', '/api/admin/state', undefined, { admin: true }),
  setWhitelist: (text) => request('PUT', '/api/admin/whitelist', { text }, { admin: true }),
  resetWinners: () => request('POST', '/api/admin/reset', {}, { admin: true }),
  draw: () => request('POST', '/api/draw', undefined, { admin: true }),
  confirm: () => request('POST', '/api/draw/confirm', undefined, { admin: true }),
  bossDraw: () => request('POST', '/api/boss/draw'),
  bossConfirm: () => request('POST', '/api/boss/confirm'),
};
