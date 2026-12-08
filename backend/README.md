# Paper-trading demo API

This is a demo-only backend using Express and Turso/libSQL. Accounts receive virtual
credits and can paper-trade synthetic assets. Prices are fixed sample data; they
are not live quotes or recommendations. The API does not provide deposits,
withdrawals, payment processing, brokerage connections, investment plans, or
promised returns.

## Run locally

Requirements: Node.js 20+. Local development uses a SQLite file; deployment uses Turso.

1. Copy `.env.example` to `.env`.
2. Set `JWT_SECRET` to a random value of at least 32 characters.
3. Keep `TURSO_DATABASE_URL=file:./local.db` for local development, or set it and
   `TURSO_AUTH_TOKEN` to the credentials for your Turso database.
4. From this directory run `npm install`, `npm test`, then `npm start`.

The API listens on port 4000 by default. Update `CLIENT_ORIGIN` to the exact
origin(s) serving the frontend. Do not expose this demo service as a real
financial product.
The frontend is published from `tslaxainvestment.pro/`; the `/api/*` rewrite
routes requests to the Netlify Function while the remaining HTML and assets are
served as static files. The original app landing and authentication pages are
under `/app/`; successful sign-in or registration opens `/dashboard.html`.
The API creates the `users` table on startup, storing portfolio state as JSON
alongside the account. Turso credentials are configured as Netlify environment
variables, not committed to the repository.
On the first startup after this update, all existing accounts' cash and starting
balances are reset to zero. Account details, holdings, and trade history remain
unchanged.

## Deploy to Netlify and Turso

1. Create a Turso database and copy its database URL and auth token.
2. Connect this repository to Netlify. The included `netlify.toml` installs the
   backend dependencies, publishes the static frontend, deploys the API
   function, and rewrites `/api/*` requests.
3. In Netlify site environment variables, set `TURSO_DATABASE_URL`,
   `TURSO_AUTH_TOKEN`, and `JWT_SECRET`. Generate a unique JWT secret of at
   least 32 characters. Set `NODE_ENV` to `production`.
4. Deploy and verify `/api/health` returns a connected database status.

The prior MongoDB database is not migrated automatically; existing accounts and
demo portfolios must be recreated in the new Turso database.

## API

All responses include `X-Demo-Mode: paper-trading-only`. Amounts are integer
USD cents. Share quantities are integer thousandths of a share.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | No | Health check |
| GET | `/api` | No | API capability summary |
| POST | `/api/auth/register` | No | Create account; starts with zero virtual credits |
| POST | `/api/auth/login` | No | Issue a 30-minute bearer token |
| GET | `/api/auth/me` | Bearer | Current demo account |
| PATCH | `/api/auth/me` | Bearer | Update account name and phone |
| GET | `/api/markets` | No | Synthetic asset list and fixed sample prices |
| GET | `/api/portfolio` | Bearer | Virtual cash and paper positions |
| GET | `/api/trades` | Bearer | Up to 100 recent paper trades |
| POST | `/api/trades` | Bearer | Execute a paper trade |

Example registration:

```json
{ "name": "Demo User", "email": "demo@example.test", "password": "a-long-demo-password" }
```

Example paper trade:

```json
{ "symbol": "EVX", "side": "buy", "quantityMilliShares": 1000 }
```

The trade endpoint accepts only the synthetic tickers returned by `/api/markets`.
Portfolio updates use an atomic version check; concurrent updates that
conflict return HTTP 409 and should be retried after refreshing the portfolio.
Passwords are bcrypt-hashed, tokens are signed using the required secret, and
auth/API requests are rate limited.
