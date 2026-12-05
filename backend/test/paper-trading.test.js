import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPaperTrade,
  DemoApiError,
  summarizePortfolio,
} from '../src/domain/paper-trading.js';
import { DEMO_ASSET_BY_SYMBOL } from '../src/data/market.js';
import { parseQuantityMilliShares } from '../../tslaxainvestment.pro/app/api.js';

test('buy and sell paper units update virtual cash and position basis', () => {
  const startingPortfolio = { cashCents: 1_000_000, holdings: [] };
  const asset = DEMO_ASSET_BY_SYMBOL.get('EVX');

  const bought = applyPaperTrade(
    startingPortfolio,
    { symbol: 'EVX', side: 'buy', quantityMilliShares: 1000 },
    asset,
  );
  assert.equal(bought.cashCents, 981_575);
  assert.deepEqual(bought.holdings, [
    { symbol: 'EVX', quantityMilliShares: 1000, costBasisCents: 18_425 },
  ]);

  const sold = applyPaperTrade(
    bought,
    { symbol: 'EVX', side: 'sell', quantityMilliShares: 1000 },
    asset,
  );
  assert.equal(sold.cashCents, 1_000_000);
  assert.deepEqual(sold.holdings, []);
});

test('rejects selling more demo units than the portfolio holds', () => {
  assert.throws(
    () =>
      applyPaperTrade(
        { cashCents: 0, holdings: [] },
        { symbol: 'ORB', side: 'sell', quantityMilliShares: 1 },
        DEMO_ASSET_BY_SYMBOL.get('ORB'),
      ),
    (error) => error instanceof DemoApiError && error.status === 409,
  );
});

test('portfolio summary uses only supplied synthetic market prices', () => {
  const summary = summarizePortfolio(
    {
      cashCents: 50_000,
      holdings: [
        { symbol: 'AIX', quantityMilliShares: 2000, costBasisCents: 20_000 },
      ],
    },
    DEMO_ASSET_BY_SYMBOL,
  );

  assert.equal(summary.demoMode, true);
  assert.equal(summary.holdingsValueCents, 26_500);
  assert.equal(summary.totalValueCents, 76_500);
  assert.equal(summary.holdings[0].unrealizedChangeCents, 6_500);
});

test('frontend quantity parser accepts exact thousandth-share values', () => {
  assert.equal(parseQuantityMilliShares('1.25'), 1250);
  assert.equal(parseQuantityMilliShares('0.001'), 1);
  assert.equal(parseQuantityMilliShares('1000'), 1_000_000);
});

test('frontend quantity parser rejects unsupported precision and range', () => {
  assert.throws(() => parseQuantityMilliShares('0.0001'));
  assert.throws(() => parseQuantityMilliShares('1000.001'));
});
