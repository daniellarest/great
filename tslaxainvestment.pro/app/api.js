const TOKEN_KEY = 'paperTradingDemoToken';

export function getAccessToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function saveAccessToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAccessToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const responseText = await response.text();
  let data = null;
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(
        `The server returned an invalid response (${response.status}). The API Worker may not be deployed.`,
      );
    }
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      token &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/register')
    ) {
      clearAccessToken();
      window.location.replace('/app/login.html');
    }
    throw new Error(data?.error || `Request failed (${response.status}).`);
  }

  return data || {};
}

export function parseQuantityMilliShares(value) {
  if (typeof value !== 'string' || !/^\d{1,4}(?:\.\d{1,3})?$/.test(value)) {
    throw new Error('Enter a quantity with up to 3 decimal places.');
  }

  const [whole, fraction = ''] = value.split('.');
  const quantityMilliShares = Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
  if (
    !Number.isSafeInteger(quantityMilliShares) ||
    quantityMilliShares < 1 ||
    quantityMilliShares > 1_000_000
  ) {
    throw new Error('Quantity must be between 0.001 and 1000 shares.');
  }

  return quantityMilliShares;
}
