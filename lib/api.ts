import { BASE_URL, TOKEN_KEY } from './config';

let isRefreshing = false;
let refreshSubscribers: ((token: string) => void)[] = [];

function subscribeTokenRefresh(callback: (token: string) => void) {
  refreshSubscribers.push(callback);
}

function onTokenRefreshed(token: string) {
  refreshSubscribers.forEach(callback => callback(token));
  refreshSubscribers = [];
}

async function refreshAccessToken(): Promise<string> {
  const response = await fetch(`${BASE_URL}/auth/refresh`, {
    method: 'POST',
    credentials: 'include', // Include cookies for refresh token
  });

  if (!response.ok) {
    throw new Error('Failed to refresh token');
  }

  const data = await response.json();
  return data.access_token;
}

export async function apiJson<T>(
  path: string,
  init: RequestInit,
  token?: string,
): Promise<T> {
  const url = `${BASE_URL}${path}`;
  const options: RequestInit = { ...init };
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response = await fetch(url, { ...options, headers });

  // If 401, try to refresh token
  if (response.status === 401 && token) {
    if (!isRefreshing) {
      isRefreshing = true;
      try {
        const newToken = await refreshAccessToken();
        onTokenRefreshed(newToken);
        isRefreshing = false;

        // Update localStorage with new token
        const email = localStorage.getItem(`${TOKEN_KEY}:email`);
        const fullName = localStorage.getItem(`${TOKEN_KEY}:name`);
        localStorage.setItem(TOKEN_KEY, newToken);
        if (email) localStorage.setItem(`${TOKEN_KEY}:email`, email);
        if (fullName) localStorage.setItem(`${TOKEN_KEY}:name`, fullName);

        // Retry original request with new token
        headers.Authorization = `Bearer ${newToken}`;
        response = await fetch(url, { ...options, headers });
      } catch (error) {
        isRefreshing = false;
        // Refresh failed - clear all auth data and redirect to login
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(`${TOKEN_KEY}:email`);
        localStorage.removeItem(`${TOKEN_KEY}:name`);
        // Call backend logout to clear refresh token cookie
        await fetch(`${BASE_URL}/auth/logout`, {
          method: 'POST',
          credentials: 'include',
        }).catch(() => {}); // Ignore errors during cleanup
        // Force redirect to login
        window.location.href = '/login';
        throw new Error('Session expired. Please login again.');
      }
    } else {
      // Wait for refresh to complete
      await new Promise(resolve => {
        subscribeTokenRefresh((newToken: string) => {
          headers.Authorization = `Bearer ${newToken}`;
          resolve(newToken);
        });
      });
      response = await fetch(url, { ...options, headers });
    }
  }

  if (!response.ok) {
    let detail = await response.text();
    try {
      const json = JSON.parse(detail);
      if (json && typeof (json as any).detail === 'string') {
        detail = (json as any).detail as string;
      }
    } catch {
      // ignore JSON parse errors
    }
    throw new Error(detail || `Request failed with status ${response.status}`);
  }

  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function apiUrl(path: string, token?: string): string {
  const base = BASE_URL.replace(/\/$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${base}${cleanPath}`;
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

export async function saveToken(token: string, email: string, fullName?: string | null): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
    window.localStorage.setItem(`${TOKEN_KEY}:email`, email);
    if (fullName != null) {
      window.localStorage.setItem(`${TOKEN_KEY}:name`, fullName);
    }
  } catch {
    // ignore storage failures
  }
}

export async function loadToken(): Promise<{
  token: string | null;
  email: string | null;
  fullName: string | null;
}> {
  if (typeof window === 'undefined') {
    return { token: null, email: null, fullName: null };
  }

  try {
    const token = window.localStorage.getItem(TOKEN_KEY);
    const email = window.localStorage.getItem(`${TOKEN_KEY}:email`);
    const fullName = window.localStorage.getItem(`${TOKEN_KEY}:name`);
    return {
      token: token ?? null,
      email: email ?? null,
      fullName: fullName ?? null,
    };
  } catch {
    return { token: null, email: null, fullName: null };
  }
}

export async function clearToken(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    // Keep email/name keys so we can prefill login like the mobile app.
  } catch {
    // ignore
  }
}

export async function login(email: string, password: string): Promise<string> {
  const form = new URLSearchParams();
  form.append('username', email);
  form.append('password', password);
  form.append('grant_type', '');
  form.append('scope', '');
  form.append('client_id', '');
  form.append('client_secret', '');

  const response = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    credentials: 'include', // Include cookies for refresh token
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Login failed with status ${response.status}`);
  }

  const data = (await response.json()) as { access_token: string };
  return data.access_token;
}

export async function register(email: string, password: string, fullName?: string): Promise<void> {
  await apiJson('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, full_name: fullName ?? null }),
  });
}

export async function googleLogin(idToken: string): Promise<{
  access_token: string;
  email: string;
  full_name: string | null;
}> {
  const response = await fetch(`${BASE_URL}/auth/google`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id_token: idToken }),
    credentials: 'include', // Include cookies for refresh token
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Google login failed with status ${response.status}`);
  }

  return (await response.json()) as {
    access_token: string;
    email: string;
    full_name: string | null;
  };
}

export async function logout(): Promise<void> {
  await fetch(`${BASE_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export async function checkIsAdmin(token: string): Promise<boolean> {
  try {
    await apiJson('/admin/me', { method: 'GET' }, token);
    return true;
  } catch {
    return false;
  }
}

export async function addFavoritePrinter(printerId: number, token: string): Promise<{ status: string }> {
  return apiJson(`/printers/favorites/${printerId}`, { method: 'POST' }, token);
}

export async function removeFavoritePrinter(printerId: number, token: string): Promise<{ status: string }> {
  return apiJson(`/printers/favorites/${printerId}`, { method: 'DELETE' }, token);
}

export async function getFavoritePrinters(token: string): Promise<any[]> {
  return apiJson('/printers/favorites', { method: 'GET' }, token);
}
