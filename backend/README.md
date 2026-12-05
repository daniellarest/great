# Paper-trading demo API

This is a demo-only backend using Express and MongoDB. Accounts receive virtual
credits and can paper-trade synthetic assets. Prices are fixed sample data; they
are not live quotes or recommendations. The API does not provide deposits,
withdrawals, payment processing, brokerage connections, investment plans, or
promised returns.

## Run locally

Requirements: Node.js 20+ and a MongoDB server.

1. Copy `.env.example` to `.env`.
2. Set `JWT_SECRET` to a random value of at least 32 characters.
3. Set `MONGODB_URI` to your MongoDB connection string.
4. From this directory run `npm install`, `npm test`, then `npm start`.

The API listens on port 4000 by default. Update `CLIENT_ORIGIN` to the exact
origin(s) serving the frontend. Do not expose this demo service as a real
financial product.
The mirrored frontend is served from `tslaxainvestment.pro/`; `/` redirects to
its `index.html`, and its relative HTML, asset, and page links are served by the
same application. The original app landing and authentication pages are under
`/app/`; successful sign-in or registration opens `/app/dashboard.html`.
On startup, the API initializes the `users` collection and its email index;
MongoDB creates the database named in the path portion of `MONGODB_URI` if it
does not already exist. The demo portfolio and paper-trade history are stored
on each user document.

## API

All responses include `X-Demo-Mode: paper-trading-only`. Amounts are integer
USD cents. Share quantities are integer thousandths of a share.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | No | Health check |
| GET | `/api` | No | API capability summary |
| POST | `/api/auth/register` | No | Create account; starts with $10,000 virtual credits |
| POST | `/api/auth/login` | No | Issue a 30-minute bearer token |
| GET | `/api/auth/me` | Bearer | Current demo account |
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
Portfolio updates are atomic at the MongoDB document level; concurrent updates
that conflict return HTTP 409 and should be retried after refreshing the
portfolio. Passwords are bcrypt-hashed, tokens are signed using the required
secret, and auth/API requests are rate limited.
