import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client';
import { config } from '../config.js';

const client = createClient({
  url: config.databaseUrl,
  ...(config.databaseAuthToken
    ? { authToken: config.databaseAuthToken }
    : {}),
});

let initialization;

export class DuplicateEmailError extends Error {}

export async function initializeDatabase() {
  if (!initialization) {
    initialization = (async () => {
      await client.execute(`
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
      `);
      await client.execute(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY
        )
      `);
      await client.batch(
        [
          {
            sql: 'INSERT OR IGNORE INTO schema_migrations (version) VALUES (1)',
          },
          {
            sql: `UPDATE users
              SET cash_cents = 0, starting_cash_cents = 0
              WHERE changes() = 1`,
          },
        ],
        'write',
      );
    })().catch((error) => {
      initialization = undefined;
      throw error;
    });
  }
  await initialization;
}

export async function checkDatabase() {
  await initializeDatabase();
  await client.execute('SELECT 1');
  return true;
}

export async function closeDatabase() {
  await client.close();
}

function mapUser(row) {
  if (!row) {
    return null;
  }
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone ?? undefined,
    referralCode: row.referral_code ?? undefined,
    passwordHash: row.password_hash,
    cashCents: Number(row.cash_cents),
    startingCashCents: Number(row.starting_cash_cents),
    holdings: JSON.parse(row.holdings_json),
    recentTrades: JSON.parse(row.recent_trades_json),
    createdAt: new Date(row.created_at),
    version: Number(row.version),
  };
}

export async function createUser({
  name,
  email,
  phone,
  referralCode,
  passwordHash,
}) {
  await initializeDatabase();
  const user = {
    id: randomUUID(),
    name,
    email,
    phone,
    referralCode,
    passwordHash,
    cashCents: 0,
    startingCashCents: 0,
    holdings: [],
    recentTrades: [],
    createdAt: new Date(),
    version: 0,
  };

  try {
    await client.execute({
      sql: `INSERT INTO users (
        id, name, email, phone, referral_code, password_hash, cash_cents,
        starting_cash_cents, holdings_json, recent_trades_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        user.id,
        user.name,
        user.email,
        user.phone ?? null,
        user.referralCode ?? null,
        user.passwordHash,
        user.cashCents,
        user.startingCashCents,
        JSON.stringify(user.holdings),
        JSON.stringify(user.recentTrades),
        user.createdAt.toISOString(),
      ],
    });
  } catch (error) {
    if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new DuplicateEmailError('An account with that email already exists.');
    }
    throw error;
  }
  return user;
}

export async function findUserByEmail(email) {
  await initializeDatabase();
  const result = await client.execute({
    sql: 'SELECT * FROM users WHERE email = ?',
    args: [email],
  });
  return mapUser(result.rows[0]);
}

export async function findUserById(id) {
  if (typeof id !== 'string') {
    return null;
  }
  await initializeDatabase();
  const result = await client.execute({
    sql: 'SELECT * FROM users WHERE id = ?',
    args: [id],
  });
  return mapUser(result.rows[0]);
}

export async function updateUserProfile(user, { name, phone }) {
  await initializeDatabase();
  const result = await client.execute({
    sql: 'UPDATE users SET name = ?, phone = ? WHERE id = ?',
    args: [name, phone || null, user.id],
  });
  if (result.rowsAffected !== 1) {
    return false;
  }

  user.name = name;
  user.phone = phone || undefined;
  return true;
}

export async function saveUserPortfolio(user, portfolio) {
  await initializeDatabase();
  const recentTrades = portfolio.recentTrades.slice(-100);
  const result = await client.execute({
    sql: `UPDATE users
      SET cash_cents = ?, holdings_json = ?, recent_trades_json = ?,
          version = version + 1
      WHERE id = ? AND version = ?`,
    args: [
      portfolio.cashCents,
      JSON.stringify(portfolio.holdings),
      JSON.stringify(recentTrades),
      user.id,
      user.version,
    ],
  });
  if (result.rowsAffected !== 1) {
    return false;
  }

  user.cashCents = portfolio.cashCents;
  user.holdings = portfolio.holdings;
  user.recentTrades = recentTrades;
  user.version += 1;
  return true;
}
