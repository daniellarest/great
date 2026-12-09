import jwt from 'jsonwebtoken';
import { findUserById } from '../models/User.js';
import { config } from '../config.js';

export async function authenticate(req, res, next) {
  const authorization = req.get('authorization') ?? '';
  const match = /^Bearer ([^\s]+)$/.exec(authorization);
  if (!match) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  let payload;
  try {
    payload = jwt.verify(match[1], config.jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'great-paper-trading-demo',
      audience: 'great-paper-trading-client',
    });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired access token.' });
  }

  if (typeof payload !== 'object' || payload.demo !== true) {
    return res.status(401).json({ error: 'Invalid demo access token.' });
  }

  try {
    // req.db will be the D1 binding (we will attach it later)
    const user = await findUserById(req.db, payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}
