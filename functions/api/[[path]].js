import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createUser, findUserByEmail, findUserById, initializeDatabase } from '../../backend/src/models/User.js';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    createdAt: user.createdAt,
  };
}

function jwtSecret(env) {
  const secret = env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32 || secret.startsWith('replace-with-')) {
    return null;
  }
  return secret;
}

function issueToken(user, secret) {
  return jwt.sign({ sub: user.id, demo: true }, secret, {
    expiresIn: '30m',
    issuer: 'great-paper-trading-demo',
    audience: 'great-paper-trading-client',
  });
}

function credentials(body, registration = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.', status: 400 };
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'A valid email address is required.', status: 400 };
  }
  if (!password || Buffer.byteLength(password, 'utf8') > 72 || (registration && password.length < 12)) {
    return { error: registration ? 'Password must be 12-72 UTF-8 bytes.' : 'Invalid email or password.', status: 400 };
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (registration && (name.length < 1 || name.length > 100)) {
    return { error: 'Name must be between 1 and 100 characters.', status: 400 };
  }
  if (phone.length > 32 || (phone && !/^[+\d\s().-]+$/.test(phone))) {
    return { error: 'Phone number has an invalid format.', status: 400 };
  }

  const referralCode = typeof body.referralCode === 'string' ? body.referralCode.trim() : '';
  if (registration && (referralCode.length > 32 || (referralCode && !/^[A-Za-z0-9_-]+$/.test(referralCode)))) {
    return { error: 'Referral code has an invalid format.', status: 400 };
  }

  return { email, password, name, phone: phone || undefined, referralCode: referralCode || undefined };
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '') || '/';

  if (!env?.DB) {
    return json({ error: 'Database is not configured for this deployment.' }, 500);
  }

  try {
    await initializeDatabase(env.DB);

    if (request.method === 'GET' && path === '/') {
      return json({ demoMode: true, endpoints: ['POST /api/auth/register', 'POST /api/auth/login', 'GET /api/auth/me'] });
    }
    if (request.method === 'GET' && path === '/health') {
      return json({ ok: true, demoMode: true, database: 'connected' });
    }

    if (path === '/auth/register' && request.method === 'POST') {
      const secret = jwtSecret(env);
      if (!secret) return json({ error: 'JWT_SECRET is not configured for this deployment.' }, 500);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'Request body contains invalid JSON.' }, 400); }
      const result = credentials(body, true);
      if (result.error) return json({ error: result.error }, result.status);

      try {
        const passwordHash = await bcrypt.hash(result.password, 12);
        const user = await createUser(env.DB, {
          name: result.name,
          email: result.email,
          phone: result.phone,
          referralCode: result.referralCode,
          passwordHash,
        });
        return json({ demoMode: true, accessToken: issueToken(user, secret), tokenType: 'Bearer', expiresInSeconds: 1800, user: publicUser(user) }, 201);
      } catch (error) {
        if (error?.constructor?.name === 'DuplicateEmailError' || /UNIQUE|constraint failed/i.test(error?.message || '')) {
          return json({ error: 'An account with that email already exists.' }, 409);
        }
        throw error;
      }
    }

    if (path === '/auth/login' && request.method === 'POST') {
      const secret = jwtSecret(env);
      if (!secret) return json({ error: 'JWT_SECRET is not configured for this deployment.' }, 500);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'Request body contains invalid JSON.' }, 400); }
      const result = credentials(body);
      if (result.error) return json({ error: result.error }, result.status);
      const user = await findUserByEmail(env.DB, result.email);
      if (!user || !(await bcrypt.compare(result.password, user.passwordHash))) {
        return json({ error: 'Invalid email or password.' }, 401);
      }
      return json({ demoMode: true, accessToken: issueToken(user, secret), tokenType: 'Bearer', expiresInSeconds: 1800, user: publicUser(user) });
    }

    if (path === '/auth/me' && request.method === 'GET') {
      const secret = jwtSecret(env);
      if (!secret) return json({ error: 'JWT_SECRET is not configured for this deployment.' }, 500);
      const authorization = request.headers.get('authorization') || '';
      const match = /^Bearer ([^\s]+)$/.exec(authorization);
      if (!match) return json({ error: 'Authentication required.' }, 401);
      let payload;
      try {
        payload = jwt.verify(match[1], secret, { algorithms: ['HS256'], issuer: 'great-paper-trading-demo', audience: 'great-paper-trading-client' });
      } catch {
        return json({ error: 'Invalid or expired access token.' }, 401);
      }
      const user = await findUserById(env.DB, payload.sub);
      if (!user) return json({ error: 'Account no longer exists.' }, 401);
      return json({ demoMode: true, user: publicUser(user) });
    }

    return json({ error: 'API route not found.' }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: 'Internal server error.' }, 500);
  }
}
