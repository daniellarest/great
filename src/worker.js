import worker from './index.js';

const BALANCE_FIELDS = [
  'wallet_balance_cents',
  'profit_earned_cents',
  'total_deposited_cents',
  'active_investments_cents',
];

function decodeJwtPayload(token) {
  try {
    const encoded = token.split('.')[1];
    if (!encoded) return null;
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

async function addPortfolioBalances(request, response, env) {
  if (!response.ok) return response;
  const authorization = request.headers.get('Authorization') || '';
  const match = /^Bearer (.+)$/.exec(authorization);
  const payload = match ? decodeJwtPayload(match[1]) : null;
  if (!payload || typeof payload.sub !== 'string') return response;

  const account = await env.DB.prepare(
    `SELECT ${BALANCE_FIELDS.join(', ')} FROM users WHERE id = ?`,
  ).bind(payload.sub).first();
  if (!account) return response;

  const portfolio = await response.json();
  const headers = new Headers(response.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.delete('Content-Length');
  headers.delete('Content-Encoding');
  headers.delete('ETag');

  return new Response(JSON.stringify({
    ...portfolio,
    cashCents: Number(account.wallet_balance_cents ?? portfolio.cashCents ?? 0),
    walletBalanceCents: Number(account.wallet_balance_cents || 0),
    profitEarnedCents: Number(account.profit_earned_cents || 0),
    totalDepositedCents: Number(account.total_deposited_cents || 0),
    activeInvestmentsCents: Number(account.active_investments_cents || 0),
  }), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function injectDashboardMetrics(response) {
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) {
    return response;
  }

  const html = await response.text();
  if (html.includes('/app/dashboard-balances.js') || !html.match(/<\/body\s*>/i)) {
    return response;
  }

  const updatedHtml = html.replace(
    /<\/body\s*>/i,
    '<script type="module" src="/app/dashboard-balances.js"></script></body>',
  );
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  headers.delete('Content-Encoding');
  headers.delete('ETag');

  return new Response(updatedHtml, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const response = await worker.fetch(request, env, ctx);

    if (url.pathname === '/api/portfolio' && request.method === 'GET') {
      return addPortfolioBalances(request, response, env);
    }

    if (url.pathname === '/dashboard.html' && request.method === 'GET') {
      return injectDashboardMetrics(response);
    }

    return response;
  },
};
