const TEXT_ENCODER = new TextEncoder();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Demo-Mode': 'paper-trading-only',
    },
  });
}

function base64Url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlEncode(value) {
  return base64Url(TEXT_ENCODER.encode(value));
}

function base64UrlDecode(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(value));
}

async function issueToken(userId, secret) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    sub: userId,
    demo: true,
    iss: 'great-paper-trading-demo',
    aud: 'great-paper-trading-client',
    iat: now,
    exp: now + 1800,
  }));
  const unsigned = `${header}.${payload}`;
  const signature = base64Url(await hmac(secret, unsigned));
  return `${unsigned}.${signature}`;
}

async function verifyToken(token, secret) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = base64Url(await hmac(secret, unsigned));
  if (expected !== parts[2]) return null;

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    payload.demo !== true ||
    payload.iss !== 'great-paper-trading-demo' ||
    payload.aud !== 'great-paper-trading-client' ||
    typeof payload.sub !== 'string' ||
    typeof payload.exp !== 'number' ||
    payload.exp < now
  ) {
    return null;
  }
  return payload;
}

function randomSalt() {
  return crypto.getRandomValues(new Uint8Array(16));
}

async function hashPassword(password) {
  const salt = randomSalt();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 12000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return `pbkdf2$12000$${base64Url(salt)}$${base64Url(new Uint8Array(bits))}`;
}

async function verifyPassword(password, encoded) {
  const parts = encoded?.split('$');
  if (parts?.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isSafeInteger(iterations) || iterations < 1) return false;

  const salt = base64UrlDecode(parts[2]);
  const expected = base64UrlDecode(parts[3]);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    expected.length * 8,
  );
  const actual = new Uint8Array(bits);

  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
  return mismatch === 0;
}

async function initializeDatabase(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      phone TEXT,
      referral_code TEXT,
      password_hash TEXT NOT NULL,
      cash_cents INTEGER NOT NULL DEFAULT 0,
      starting_cash_cents INTEGER NOT NULL DEFAULT 0,
      holdings_json TEXT NOT NULL DEFAULT '[]',
      recent_trades_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 0,
      wallet_balance_cents INTEGER NOT NULL DEFAULT 0,
      profit_earned_cents INTEGER NOT NULL DEFAULT 0,
      total_deposited_cents INTEGER NOT NULL DEFAULT 0,
      active_investments_cents INTEGER NOT NULL DEFAULT 0
    )
  `).run();

  const tableInfo = await db.prepare('PRAGMA table_info(users)').all();
  const existingColumns = new Set((tableInfo.results || []).map((column) => column.name));
  const additions = [
    ['wallet_balance_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['profit_earned_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['total_deposited_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['active_investments_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ];

  for (const [column, definition] of additions) {
    if (existingColumns.has(column)) continue;
    try {
      await db.prepare(`ALTER TABLE users ADD COLUMN ${column} ${definition}`).run();
      if (column === 'wallet_balance_cents') {
        await db.prepare('UPDATE users SET wallet_balance_cents = cash_cents').run();
      }
    } catch (error) {
      if (!/duplicate column/i.test(error?.message || '')) throw error;
    }
  }

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS admin_balance_adjustments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      admin_email TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      reason TEXT,
      amount_cents INTEGER,
      created_at TEXT NOT NULL
    )
  `).run();

  // Ensure the built-in admin account exists (login via the same /app/login.html route).
  const adminEmail = 'admin@tesla.com';
  const existingAdmin = await db.prepare('SELECT id FROM users WHERE email = ?').bind(adminEmail).first();
  if (!existingAdmin) {
    const passwordHash = await hashPassword('admin@123');
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await db.prepare(`
      INSERT INTO users (
        id, name, email, phone, referral_code, password_hash,
        cash_cents, starting_cash_cents, holdings_json, recent_trades_json, created_at,
        wallet_balance_cents, profit_earned_cents, total_deposited_cents, active_investments_cents
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, '[]', '[]', ?, 0, 0, 0, 0)
    `).bind(
      id,
      'Platform Admin',
      adminEmail,
      null,
      null,
      passwordHash,
      createdAt,
    ).run();
  }
}

function publicUser(row) {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone ?? '',
    createdAt: row.created_at,
    walletBalanceCents: Number(row.wallet_balance_cents ?? row.cash_cents ?? 0),
    profitEarnedCents: Number(row.profit_earned_cents || 0),
    totalDepositedCents: Number(row.total_deposited_cents || 0),
    activeInvestmentsCents: Number(row.active_investments_cents || 0),
  };
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone ?? undefined,
    passwordHash: row.password_hash,
    cashCents: Number(row.wallet_balance_cents ?? row.cash_cents ?? 0),
    walletBalanceCents: Number(row.wallet_balance_cents ?? row.cash_cents ?? 0),
    profitEarnedCents: Number(row.profit_earned_cents || 0),
    totalDepositedCents: Number(row.total_deposited_cents || 0),
    activeInvestmentsCents: Number(row.active_investments_cents || 0),
    startingCashCents: Number(row.starting_cash_cents || 0),
    holdings: JSON.parse(row.holdings_json || '[]'),
    recentTrades: JSON.parse(row.recent_trades_json || '[]'),
    createdAt: row.created_at,
    version: Number(row.version || 0),
  };
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function authenticate(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  const match = /^Bearer (.+)$/.exec(authorization);
  if (!match) return { error: json({ error: 'Authentication required.' }, 401) };

  const payload = await verifyToken(match[1], env.JWT_SECRET);
  if (!payload) return { error: json({ error: 'Invalid or expired access token.' }, 401) };

  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(payload.sub).first();
  const user = mapUser(row);
  if (!user) return { error: json({ error: 'Account no longer exists.' }, 401) };
  return { user };
}

async function authenticateAdmin(request, env) {
  const auth = await authenticate(request, env);
  if (auth.error) return auth;

  const configuredAdminEmail = (
    typeof env.ADMIN_EMAIL === 'string' && env.ADMIN_EMAIL.trim()
      ? env.ADMIN_EMAIL.trim().toLowerCase()
      : 'admin@tesla.com'
  );
  if (auth.user.email.toLowerCase() !== configuredAdminEmail) {
    return { error: json({ error: 'Administrator access required.' }, 403) };
  }
  return auth;
}

async function handleAdminRequest(request, env, url) {
  const auth = await authenticateAdmin(request, env);
  if (auth.error) return auth.error;
  const adminEmail = auth.user.email.toLowerCase();

  if (url.pathname === '/api/admin/users' && request.method === 'GET') {
    const search = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const rows = await env.DB.prepare(`
      SELECT id, name, email, phone, wallet_balance_cents, profit_earned_cents,
        total_deposited_cents, active_investments_cents, created_at
      FROM users
      WHERE (? = '' OR instr(lower(name), lower(?)) > 0 OR instr(lower(email), lower(?)) > 0)
      ORDER BY created_at DESC
      LIMIT 200
    `).bind(search, search, search).all();
    const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first();
    return json({
      total: Number(count?.total || 0),
      users: (rows.results || []).map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone || '',
        walletBalanceCents: Number(row.wallet_balance_cents || 0),
        profitEarnedCents: Number(row.profit_earned_cents || 0),
        totalDepositedCents: Number(row.total_deposited_cents || 0),
        activeInvestmentsCents: Number(row.active_investments_cents || 0),
        createdAt: row.created_at,
      })),
    });
  }

  const match = /^\/api\/admin\/users\/([^/]+)\/balances$/.exec(url.pathname);
  if (match && request.method === 'PATCH') {
    let userId;
    try {
      userId = decodeURIComponent(match[1]);
    } catch {
      return json({ error: 'Invalid account identifier.' }, 400);
    }

    const body = await readJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Request body must be an object.' }, 400);
    }

    const fields = [
      ['walletBalanceCents', 'wallet_balance_cents'],
      ['profitEarnedCents', 'profit_earned_cents'],
      ['totalDepositedCents', 'total_deposited_cents'],
      ['activeInvestmentsCents', 'active_investments_cents'],
    ];
    for (const [apiName] of fields) {
      if (!Number.isSafeInteger(body[apiName]) || body[apiName] < 0 || body[apiName] > 1_000_000_000_000) {
        return json({ error: `Invalid ${apiName}; provide a non-negative amount in cents.` }, 400);
      }
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 3 || reason.length > 200) {
      return json({ error: 'Add an audit note between 3 and 200 characters.' }, 400);
    }

    const before = await env.DB.prepare(`
      SELECT wallet_balance_cents, profit_earned_cents, total_deposited_cents, active_investments_cents
      FROM users WHERE id = ?
    `).bind(userId).first();
    if (!before) return json({ error: 'Account not found.' }, 404);

    const after = Object.fromEntries(fields.map(([apiName]) => [apiName, body[apiName]]));
    const changeId = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE users SET
          wallet_balance_cents = ?, cash_cents = ?, profit_earned_cents = ?,
          total_deposited_cents = ?, active_investments_cents = ?, version = version + 1
        WHERE id = ?
      `).bind(
        body.walletBalanceCents,
        body.walletBalanceCents,
        body.profitEarnedCents,
        body.totalDepositedCents,
        body.activeInvestmentsCents,
        userId,
      ),
      env.DB.prepare(`
        INSERT INTO admin_balance_adjustments (
          id, user_id, admin_email, before_json, after_json, reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(changeId, userId, adminEmail, JSON.stringify(before), JSON.stringify(after), reason, timestamp),
    ]);

    return json({ ok: true, changeId, userId, balances: after, updatedAt: timestamp });
  }

  return json({ error: 'Admin route not found.' }, 404);
}

const ASSETS = Object.freeze([
  { symbol: 'EVX', name: 'Synthetic Electric Mobility Index', priceCents: 18425, changeBasisPoints: 125, currency: 'USD', simulated: true },
  { symbol: 'ORB', name: 'Synthetic Space Exploration Index', priceCents: 9270, changeBasisPoints: -80, currency: 'USD', simulated: true },
  { symbol: 'NLC', name: 'Synthetic Neural Computing Index', priceCents: 24680, changeBasisPoints: 210, currency: 'USD', simulated: true },
  { symbol: 'AIX', name: 'Synthetic AI Systems Index', priceCents: 13250, changeBasisPoints: 45, currency: 'USD', simulated: true },
]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      if (!env.DB) return json({ error: 'D1 database binding is missing.' }, 500);
      if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
        return json({ error: 'JWT_SECRET is missing or shorter than 32 characters.' }, 500);
      }

      try {
        await initializeDatabase(env.DB);

        if (url.pathname.startsWith('/api/admin/')) {
          return await handleAdminRequest(request, env, url);
        }

        if (url.pathname === '/api/health') {
          await env.DB.prepare('SELECT 1').first();
          return json({ ok: true, demoMode: true, database: 'connected' });
        }

        if (url.pathname === '/api') {
          return json({
            demoMode: true,
            description: 'Paper-trading API with synthetic demo assets and virtual credits only.',
            endpoints: ['POST /api/auth/register', 'POST /api/auth/login', 'GET /api/auth/me', 'GET /api/markets'],
          });
        }

        if (url.pathname === '/api/auth/register' && request.method === 'POST') {
          const body = await readJson(request);
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return json({ error: 'Request body must be a JSON object.' }, 400);
          }

          const name = typeof body.name === 'string' ? body.name.trim() : '';
          const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          const password = typeof body.password === 'string' ? body.password : '';
          const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
          const referralCode = typeof body.referralCode === 'string' ? body.referralCode.trim() : '';

          if (name.length < 1 || name.length > 100) return json({ error: 'Name must be between 1 and 100 characters.' }, 400);
          if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'A valid email address is required.' }, 400);
          if (!password || password.length < 12 || password.length > 72) return json({ error: 'Password must be 12-72 characters.' }, 400);
          if (phone.length > 32 || (phone && !/^[+\d\s().-]+$/.test(phone))) return json({ error: 'Phone number has an invalid format.' }, 400);
          if (referralCode.length > 32 || (referralCode && !/^[A-Za-z0-9_-]+$/.test(referralCode))) return json({ error: 'Referral code has an invalid format.' }, 400);

          const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
          if (existing) return json({ error: 'An account with that email already exists.' }, 409);

          const id = crypto.randomUUID();
          const passwordHash = await hashPassword(password);
          const createdAt = new Date().toISOString();

          await env.DB.prepare(`
            INSERT INTO users (
              id, name, email, phone, referral_code, password_hash,
              cash_cents, starting_cash_cents, holdings_json, recent_trades_json, created_at,
              wallet_balance_cents, profit_earned_cents, total_deposited_cents, active_investments_cents
            ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, '[]', '[]', ?, 0, 0, 0, 0)
          `).bind(id, name, email, phone || null, referralCode || null, passwordHash, createdAt).run();

          const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
          const accessToken = await issueToken(id, env.JWT_SECRET);
          return json({
            demoMode: true,
            accessToken,
            tokenType: 'Bearer',
            expiresInSeconds: 1800,
            user: publicUser(row),
          }, 201);
        }

        if (url.pathname === '/api/auth/login' && request.method === 'POST') {
          const body = await readJson(request);
          const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
          const password = typeof body?.password === 'string' ? body.password : '';
          const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
          const user = mapUser(row);
          if (!user || !(await verifyPassword(password, user.passwordHash))) {
            return json({ error: 'Invalid email or password.' }, 401);
          }
          return json({
            demoMode: true,
            accessToken: await issueToken(user.id, env.JWT_SECRET),
            tokenType: 'Bearer',
            expiresInSeconds: 1800,
            user: publicUser(row),
          });
        }

        if (url.pathname === '/api/auth/me') {
          const auth = await authenticate(request, env);
          if (auth.error) return auth.error;
          if (request.method === 'GET') return json({ demoMode: true, user: publicUser(auth.user) });
          if (request.method === 'PATCH') {
            const body = await readJson(request);
            const name = typeof body?.name === 'string' ? body.name.trim() : '';
            const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
            if (name.length < 1 || name.length > 100) return json({ error: 'Name must be between 1 and 100 characters.' }, 400);
            if (phone.length > 32 || (phone && !/^[+\d\s().-]+$/.test(phone))) return json({ error: 'Phone number has an invalid format.' }, 400);
            await env.DB.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').bind(name, phone || null, auth.user.id).run();
            const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.id).first();
            return json({ demoMode: true, user: publicUser(row) });
          }
        }

        if (url.pathname === '/api/markets' && request.method === 'GET') {
          return json({ demoMode: true, assets: ASSETS });
        }

        if (url.pathname === '/api/portfolio' && request.method === 'GET') {
          const auth = await authenticate(request, env);
          if (auth.error) return auth.error;
          const holdings = auth.user.holdings;
          const holdingsValueCents = holdings.reduce((total, holding) => {
            const asset = ASSETS.find((item) => item.symbol === holding.symbol);
            return total + (asset ? Math.round((holding.quantityMilliShares * asset.priceCents) / 1000) : 0);
          }, 0);
          return json({
            demoMode: true,
            currency: 'USD',
            cashCents: auth.user.cashCents,
            walletBalanceCents: auth.user.walletBalanceCents,
            profitEarnedCents: auth.user.profitEarnedCents,
            totalDepositedCents: auth.user.totalDepositedCents,
            activeInvestmentsCents: auth.user.activeInvestmentsCents,
            startingCashCents: auth.user.startingCashCents,
            holdings,
            holdingsValueCents,
            totalValueCents: auth.user.cashCents + holdingsValueCents,
          });
        }

        if (url.pathname === '/api/trades' && request.method === 'GET') {
          const auth = await authenticate(request, env);
          if (auth.error) return auth.error;
          return json({ demoMode: true, trades: [...auth.user.recentTrades].reverse() });
        }

        return json({ error: 'API route not found.' }, 404);
      } catch (error) {
        console.error(error);
        return json({ error: 'Internal server error.' }, 500);
      }
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },
};
