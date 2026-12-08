import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-for-user-storage-tests-123456';
process.env.TURSO_DATABASE_URL = 'file::memory:';

const {
  closeDatabase,
  createUser,
  DuplicateEmailError,
  findUserByEmail,
  findUserById,
  initializeDatabase,
  saveUserPortfolio,
  updateUserProfile,
} = await import('../src/models/User.js');
const { app } = await import('../src/app.js');

test.after(async () => {
  await closeDatabase();
});

test('Turso storage creates accounts and rejects stale portfolio updates', async () => {
  await initializeDatabase();
  const user = await createUser({
    name: 'Demo User',
    email: 'demo@example.test',
    passwordHash: 'hashed-password',
  });
  assert.equal(user.cashCents, 0);
  assert.equal(user.startingCashCents, 0);
  assert.deepEqual(user.holdings, []);
  assert.deepEqual(user.recentTrades, []);

  await assert.rejects(
    createUser({
      name: 'Duplicate User',
      email: 'DEMO@example.test',
      passwordHash: 'another-hash',
    }),
    DuplicateEmailError,
  );

  const staleUser = { ...user };
  const portfolio = {
    cashCents: 950_000,
    holdings: [
      { symbol: 'EVX', quantityMilliShares: 1000, costBasisCents: 50_000 },
    ],
    recentTrades: [
      {
        id: 'trade-1',
        symbol: 'EVX',
        side: 'buy',
        quantityMilliShares: 1000,
        priceCents: 50_000,
        totalCents: 50_000,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ],
  };
  assert.equal(await saveUserPortfolio(user, portfolio), true);
  assert.equal(
    await saveUserPortfolio(staleUser, {
      ...portfolio,
      cashCents: 900_000,
    }),
    false,
  );

  const savedUser = await findUserById(user.id);
  assert.equal(savedUser.cashCents, 950_000);
  assert.equal(savedUser.holdings[0].symbol, 'EVX');
  assert.equal(savedUser.recentTrades[0].id, 'trade-1');
  assert.equal((await findUserByEmail(user.email)).id, user.id);

  assert.equal(
    await updateUserProfile(user, {
      name: 'Updated Demo User',
      phone: '+1234567890',
    }),
    true,
  );
  const updatedUser = await findUserById(user.id);
  assert.equal(updatedUser.name, 'Updated Demo User');
  assert.equal(updatedUser.phone, '+1234567890');
});

test('authenticated profile API returns and persists account-specific details', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const registration = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Profile Test User',
        email: 'profile-test@example.test',
        phone: '+441234567890',
        password: 'a-long-test-password',
      }),
    });
    assert.equal(registration.status, 201);
    const registeredAccount = await registration.json();
    assert.equal(registeredAccount.user.phone, '+441234567890');

    const headers = {
      Authorization: `Bearer ${registeredAccount.accessToken}`,
      'Content-Type': 'application/json',
    };
    const portfolio = await fetch(`${baseUrl}/api/portfolio`, { headers });
    assert.equal(portfolio.status, 200);
    const newAccountPortfolio = await portfolio.json();
    assert.equal(newAccountPortfolio.cashCents, 0);
    assert.equal(newAccountPortfolio.startingCashCents, 0);

    const update = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        name: 'Updated Profile User',
        phone: '+33123456789',
      }),
    });
    assert.equal(update.status, 200);
    assert.deepEqual((await update.json()).user, {
      ...registeredAccount.user,
      name: 'Updated Profile User',
      phone: '+33123456789',
    });

    const currentProfile = await fetch(`${baseUrl}/api/auth/me`, {
      headers,
    });
    assert.equal(currentProfile.status, 200);
    assert.equal((await currentProfile.json()).user.phone, '+33123456789');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
