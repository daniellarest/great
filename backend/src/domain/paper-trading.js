const MAX_QUANTITY_MILLI_SHARES = 1_000_000;

export class DemoApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validateOrder(order) {
  if (!order || typeof order !== 'object' || Array.isArray(order)) {
    throw new DemoApiError(400, 'A trade order is required.');
  }

  const { symbol, side, quantityMilliShares } = order;
  if (typeof symbol !== 'string' || !/^[A-Z]{2,5}$/.test(symbol)) {
    throw new DemoApiError(400, 'symbol must be a valid demo asset ticker.');
  }
  if (side !== 'buy' && side !== 'sell') {
    throw new DemoApiError(400, 'side must be buy or sell.');
  }
  if (
    !Number.isSafeInteger(quantityMilliShares) ||
    quantityMilliShares < 1 ||
    quantityMilliShares > MAX_QUANTITY_MILLI_SHARES
  ) {
    throw new DemoApiError(
      400,
      'quantityMilliShares must be an integer from 1 to 1000000.',
    );
  }

  return { symbol, side, quantityMilliShares };
}

export function applyPaperTrade(portfolio, order, asset, createdAt = new Date()) {
  const validOrder = validateOrder(order);
  if (!asset || asset.symbol !== validOrder.symbol) {
    throw new DemoApiError(404, 'Demo asset not found.');
  }

  const totalCents = Math.round(
    (validOrder.quantityMilliShares * asset.priceCents) / 1000,
  );
  if (totalCents < 1 || !Number.isSafeInteger(totalCents)) {
    throw new DemoApiError(400, 'Trade size is outside the supported range.');
  }

  const holdings = portfolio.holdings.map((holding) => ({ ...holding }));
  const holdingIndex = holdings.findIndex(
    (holding) => holding.symbol === validOrder.symbol,
  );
  const currentHolding =
    holdingIndex === -1
      ? { symbol: validOrder.symbol, quantityMilliShares: 0, costBasisCents: 0 }
      : holdings[holdingIndex];
  let cashCents = portfolio.cashCents;
  let nextHolding;

  if (validOrder.side === 'buy') {
    if (cashCents < totalCents) {
      throw new DemoApiError(409, 'Not enough virtual demo credits.');
    }

    cashCents -= totalCents;
    nextHolding = {
      symbol: validOrder.symbol,
      quantityMilliShares:
        currentHolding.quantityMilliShares + validOrder.quantityMilliShares,
      costBasisCents: currentHolding.costBasisCents + totalCents,
    };
  } else {
    if (currentHolding.quantityMilliShares < validOrder.quantityMilliShares) {
      throw new DemoApiError(409, 'Not enough demo units to sell.');
    }

    const remainingQuantity =
      currentHolding.quantityMilliShares - validOrder.quantityMilliShares;
    const costBasisRemoved =
      remainingQuantity === 0
        ? currentHolding.costBasisCents
        : Math.round(
            (currentHolding.costBasisCents *
              validOrder.quantityMilliShares) /
              currentHolding.quantityMilliShares,
          );
    cashCents += totalCents;
    nextHolding = {
      symbol: validOrder.symbol,
      quantityMilliShares: remainingQuantity,
      costBasisCents: currentHolding.costBasisCents - costBasisRemoved,
    };
  }

  if (holdingIndex === -1) {
    holdings.push(nextHolding);
  } else if (nextHolding.quantityMilliShares === 0) {
    holdings.splice(holdingIndex, 1);
  } else {
    holdings[holdingIndex] = nextHolding;
  }

  return {
    cashCents,
    holdings,
    trade: {
      symbol: validOrder.symbol,
      side: validOrder.side,
      quantityMilliShares: validOrder.quantityMilliShares,
      priceCents: asset.priceCents,
      totalCents,
      createdAt,
    },
  };
}

export function summarizePortfolio(portfolio, assetsBySymbol) {
  const holdings = portfolio.holdings.map((holding) => {
    const asset = assetsBySymbol.get(holding.symbol);
    if (!asset) {
      throw new Error(`Unknown asset in demo portfolio: ${holding.symbol}`);
    }

    const marketValueCents = Math.round(
      (holding.quantityMilliShares * asset.priceCents) / 1000,
    );
    return {
      symbol: holding.symbol,
      name: asset.name,
      quantityMilliShares: holding.quantityMilliShares,
      costBasisCents: holding.costBasisCents,
      marketValueCents,
      unrealizedChangeCents: marketValueCents - holding.costBasisCents,
    };
  });
  const holdingsValueCents = holdings.reduce(
    (total, holding) => total + holding.marketValueCents,
    0,
  );

  return {
    demoMode: true,
    currency: 'USD',
    cashCents: portfolio.cashCents,
    startingCashCents: portfolio.startingCashCents ?? 1_000_000,
    holdings,
    holdingsValueCents,
    totalValueCents: portfolio.cashCents + holdingsValueCents,
  };
}
