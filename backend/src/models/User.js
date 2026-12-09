// src/models/User.js
// D1 version (replaces Turso / @libsql/client)

export class DuplicateEmailError extends Error {}

/**
 * Initialize tables (safe to call multiple times).
 * @param {D1Database} db
 */
export async function initializeDatabase(db) {
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
        phone TEXT,
        referral_code TEXT,
        password_hash TEXT NOT NULL,
        cash_cents INTEGER NOT NULL,
        starting_cash_cents INTEGER NOT NULL,
        holdings_json TEXT NOT NULL,
        recent_trades_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 0
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY
      )
    `),
    db.prepare(`INSERT OR IGNORE INTO schema_migrations (version) VALUES (1)`),
  ]);
}

/**
 * Simple health check
 * @param {D1Database} db
 */
export async function checkDatabase(db) {
  await initializeDatabase(db);
  await db.prepare('SELECT 1').first();
  return true;
}

/**
 * Map a D1 row to the application user object
 */
function mapUser(row) {
  if (!row) return null;

  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone ?? undefined,
    referralCode: row.referral_code ?? undefined,
    passwordHash: row.password_hash,
    cashCents: Number(row.cash_cents),
    startingCashCents: Number(row.starting_cash_cents),
    holdings: JSON.parse(row.holdings_json || '[]'),
    recentTrades: JSON.parse(row.recent_trades_json || '[]'),
    createdAt: new Date(row.created_at),
    version: Number(row.version),
  };
}

/**
 * Create a new user
 * @param {D1Database} db
 */
export async function createUser(db, {
  name,
  email,
  phone,
  referralCode,
  passwordHash,
}) {
  await initializeDatabase(db);

  const id = crypto.randomUUID();
  const createdAt = new Date();

  try {
    await db.prepare(`
      INSERT INTO users (
        id, name, email, phone, referral_code, password_hash,
        cash_cents, starting_cash_cents, holdings_json, recent_trades_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      name,
      email,
      phone ?? null,
      referralCode ?? null,
      passwordHash,
      0,
      0,
      JSON.stringify([]),
      JSON.stringify([]),
      createdAt.toISOString()
    ).run();
  } catch (error) {
    if (
      error.message?.includes('UNIQUE') ||
      error.message?.includes('constraint failed')
    ) {
      throw new DuplicateEmailError('An account with that email already exists.');
    }
    throw error;
  }

  return {
    id,
    name,
    email,
    phone,
    referralCode,
    passwordHash,
    cashCents: 0,
    startingCashCents: 0,
    holdings: [],
    recentTrades: [],
    createdAt,
    version: 0,
  };
}

/**
 * Find user by email
 * @param {D1Database} db
 */
export async function findUserByEmail(db, email) {
  await initializeDatabase(db);

  const row = await db.prepare(
    'SELECT * FROM users WHERE email = ?'
  ).bind(email).first();

  return mapUser(row);
}

/**
 * Find user by ID
 * @param {D1Database} db
 */
export async function findUserById(db, id) {
  if (typeof id !== 'string') return null;

  await initializeDatabase(db);

  const row = await db.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(id).first();

  return mapUser(row);
}

/**
 * Update name / phone
 * @param {D1Database} db
 */
export async function updateUserProfile(db, user, { name, phone }) {
  await initializeDatabase(db);

  const result = await db.prepare(
    'UPDATE users SET name = ?, phone = ? WHERE id = ?'
  ).bind(name, phone || null, user.id).run();

  if (result.meta.changes !== 1) {
    return false;
  }

  user.name = name;
  user.phone = phone || undefined;
  return true;
}

/**
 * Save portfolio (with optimistic locking via version)
 * @param {D1Database} db
 */
export async function saveUserPortfolio(db, user, portfolio) {
  await initializeDatabase(db);

  const recentTrades = portfolio.recentTrades.slice(-100);

  const result = await db.prepare(`
    UPDATE users
    SET cash_cents = ?,
        holdings_json = ?,
        recent_trades_json = ?,
        version = version + 1
    WHERE id = ? AND version = ?
  `).bind(
    portfolio.cashCents,
    JSON.stringify(portfolio.holdings),
    JSON.stringify(recentTrades),
    user.id,
    user.version
  ).run();

  if (result.meta.changes !== 1) {
    return false;
  }

  user.cashCents = portfolio.cashCents;
  user.holdings = portfolio.holdings;
  user.recentTrades = recentTrades;
  user.version += 1;

  return true;
}
