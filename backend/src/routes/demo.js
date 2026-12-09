import { Router } from 'express';
import { DEMO_ASSETS, DEMO_ASSET_BY_SYMBOL } from '../data/market.js';
import {
  applyPaperTrade,
  DemoApiError,
  summarizePortfolio,
} from '../domain/paper-trading.js';
import { randomUUID } from 'node:crypto';
import { authenticate } from '../middleware/authenticate.js';
import { saveUserPortfolio } from '../models/User.js';

export const demoRouter = Router();

demoRouter.get('/markets', (req, res) => {
  return res.json({
    demoMode: true,
    assets: DEMO_ASSETS.map((asset) => ({
      ...asset,
      currency: 'USD',
      simulated: true,
    })),
  });
});

demoRouter.get('/portfolio', authenticate, (req, res) => {
  return res.json(
    summarizePortfolio(req.user, DEMO_ASSET_BY_SYMBOL),
  );
});

demoRouter.get('/trades', authenticate, (req, res) => {
  const trades = [...req.user.recentTrades]
    .reverse()
    .map((trade) => ({
      id: trade.id,
      symbol: trade.symbol,
      side: trade.side,
      quantityMilliShares: trade.quantityMilliShares,
      priceCents: trade.priceCents,
      totalCents: trade.totalCents,
      currency: 'USD',
      createdAt: trade.createdAt,
      simulated: true,
    }));

  return res.json({ demoMode: true, trades });
});

demoRouter.post('/trades', authenticate, async (req, res) => {
  const symbol =
    typeof req.body?.symbol === 'string' ? req.body.symbol.toUpperCase() : '';
  const asset = DEMO_ASSET_BY_SYMBOL.get(symbol);
  if (!asset) {
    throw new DemoApiError(404, 'Demo asset not found.');
  }

  const result = applyPaperTrade(
    {
      cashCents: req.user.cashCents,
      holdings: req.user.holdings.map((holding) => ({ ...holding })),
    },
    { ...req.body, symbol },
    asset,
  );

  const trade = { ...result.trade, id: randomUUID() };
  const saved = await saveUserPortfolio(req.db, req.user, {
    cashCents: result.cashCents,
    holdings: result.holdings,
    recentTrades: [...req.user.recentTrades, trade],
  });
  if (!saved) {
    throw new DemoApiError(
      409,
      'Portfolio changed during this request. Reload it and retry.',
    );
  }

  return res.status(201).json({
    demoMode: true,
    trade,
    portfolio: summarizePortfolio(req.user, DEMO_ASSET_BY_SYMBOL),
  });
});
