import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  createUser,
  DuplicateEmailError,
  findUserByEmail,
  updateUserProfile,
} from '../models/User.js';
import { config } from '../config.js';
import { DemoApiError } from '../domain/paper-trading.js';
import { authenticate } from '../middleware/authenticate.js';

export const authRouter = Router();

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    createdAt: user.createdAt,
  };
}

function validateProfile(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new DemoApiError(400, 'Request body must be a JSON object.');
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 100) {
    throw new DemoApiError(400, 'Name must be between 1 and 100 characters.');
  }

  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (phone.length > 32 || (phone && !/^[+\d\s().-]+$/.test(phone))) {
    throw new DemoApiError(400, 'Phone number has an invalid format.');
  }

  return { name, phone };
}

function issueToken(user) {
  return jwt.sign({ sub: user.id, demo: true }, config.jwtSecret, {
    expiresIn: '30m',
    issuer: 'great-paper-trading-demo',
    audience: 'great-paper-trading-client',
  });
}

function validateCredentials(body, registration = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new DemoApiError(400, 'Request body must be a JSON object.');
  }

  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new DemoApiError(400, 'A valid email address is required.');
  }
  if (
    Buffer.byteLength(password, 'utf8') > 72 ||
    (registration && password.length < 12)
  ) {
    throw new DemoApiError(
      400,
      registration
        ? 'Password must be 12-72 UTF-8 bytes.'
        : 'Invalid email or password.',
    );
  }
  if (!password) {
    throw new DemoApiError(400, 'Password is required.');
  }

  if (!registration) {
    return { email, password };
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 100) {
    throw new DemoApiError(400, 'Name must be between 1 and 100 characters.');
  }

  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (phone.length > 32 || (phone && !/^[+\d\s().-]+$/.test(phone))) {
    throw new DemoApiError(400, 'Phone number has an invalid format.');
  }

  const referralCode =
    typeof body.referralCode === 'string' ? body.referralCode.trim() : '';
  if (
    referralCode.length > 32 ||
    (referralCode && !/^[A-Za-z0-9_-]+$/.test(referralCode))
  ) {
    throw new DemoApiError(400, 'Referral code has an invalid format.');
  }

  return {
    email,
    password,
    name,
    phone: phone || undefined,
    referralCode: referralCode || undefined,
  };
}

authRouter.post('/register', async (req, res) => {
  const { email, password, name, phone, referralCode } = validateCredentials(
    req.body,
    true,
  );
  const passwordHash = await bcrypt.hash(password, 12);

  try {
    const user = await createUser(req.db, {
      name,
      email,
      phone,
      referralCode,
      passwordHash,
    });
    return res.status(201).json({
      demoMode: true,
      accessToken: issueToken(user),
      tokenType: 'Bearer',
      expiresInSeconds: 1800,
      user: publicUser(user),
    });
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      throw new DemoApiError(409, 'An account with that email already exists.');
    }
    throw error;
  }
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = validateCredentials(req.body);
  const user = await findUserByEmail(req.db, email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new DemoApiError(401, 'Invalid email or password.');
  }

  return res.json({
    demoMode: true,
    accessToken: issueToken(user),
    tokenType: 'Bearer',
    expiresInSeconds: 1800,
    user: publicUser(user),
  });
});

authRouter.get('/me', authenticate, (req, res) => {
  return res.json({ demoMode: true, user: publicUser(req.user) });
});

authRouter.patch('/me', authenticate, async (req, res) => {
  const profile = validateProfile(req.body);
  const updated = await updateUserProfile(req.db, req.user, profile);
  if (!updated) {
    throw new DemoApiError(404, 'Account no longer exists.');
  }
  return res.json({ demoMode: true, user: publicUser(req.user) });
});
