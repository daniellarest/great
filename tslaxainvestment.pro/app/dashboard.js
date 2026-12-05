import {
  apiRequest,
  clearAccessToken,
  getAccessToken,
  parseQuantityMilliShares,
} from './api.js';

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

const quantityFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

const pageError = document.querySelector('#page-error');
const marketRows = document.querySelector('#market-rows');
const positionRows = document.querySelector('#position-rows');
const tradeRows = document.querySelector('#trade-rows');
const assetSelect = document.querySelector('#asset');
const tradeForm = document.querySelector('#trade-form');
const tradeMessage = document.querySelector('#trade-message');
const tradeButton = document.querySelector('#trade-button');
const refreshButton = document.querySelector('#refresh-button');
const demoDialog = document.querySelector('#demo-dialog');
const dialogTitle = document.querySelector('#dialog-title');
const dialogMessage = document.querySelector('#dialog-message');
const demoActionMessages = {
  deposit: {
    title: 'Deposits are disabled',
    message:
      'This demo does not accept payments or real deposits. Accounts use virtual credits only; use Paper Trade to try the simulator.',
  },
  withdraw: {
    title: 'Withdrawals are disabled',
    message:
      'There are no real funds in this paper-trading demo, so withdrawals and payouts are not available.',
  },
  crypto: {
    title: 'Crypto purchases are disabled',
    message:
      'This demo does not connect to exchanges or purchase cryptocurrency. The market list contains synthetic sample assets only.',
  },
  subscribe: {
    title: 'Subscriptions are disabled',
    message:
      'This demo does not offer investment plans, subscriptions, or promised returns.',
  },
  plans: {
    title: 'No investment plans',
    message:
      'Only paper-trading positions are available in this demo. No real investment plans are offered.',
  },
  kyc: {
    title: 'Identity verification is disabled',
    message:
      'This demo does not collect identity documents or perform KYC checks.',
  },
  'credit-card': {
    title: 'Credit cards are not available',
    message:
      'This demo does not collect card details or connect to payment providers.',
  },
  settings: {
    title: 'Demo settings',
    message:
      'This account uses fixed sample market data and virtual credits. No payment, investment, or identity settings are available.',
  },
  referrals: {
    title: 'Referrals are disabled',
    message:
      'This demo does not issue referral links, commissions, or financial rewards.',
  },
};

function formatCents(cents) {
  return money.format(cents / 100);
}

function addCell(row, value) {
  const cell = document.createElement('td');
  cell.textContent = value;
  row.append(cell);
}

function addEmptyRow(target, message, columnCount) {
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = columnCount;
  cell.className = 'empty-row';
  cell.textContent = message;
  row.append(cell);
  target.replaceChildren(row);
}

function renderMarkets(assets) {
  assetSelect.replaceChildren();
  marketRows.replaceChildren();

  for (const asset of assets) {
    const option = document.createElement('option');
    option.value = asset.symbol;
    option.textContent = `${asset.symbol} — ${asset.name}`;
    assetSelect.append(option);

    const row = document.createElement('tr');
    addCell(row, `${asset.symbol} — ${asset.name}`);
    addCell(row, formatCents(asset.priceCents));
    const change = asset.changeBasisPoints / 100;
    addCell(row, `${change > 0 ? '+' : ''}${change.toFixed(2)}%`);
    marketRows.append(row);
  }
  updateSelectedPrice(assets);
}

function updateSelectedPrice(assets) {
  const asset = assets.find((item) => item.symbol === assetSelect.value);
  document.querySelector('#asset-price').textContent = asset
    ? `Sample price: ${formatCents(asset.priceCents)} per share`
    : '';
}

function renderPortfolio(portfolio) {
  const cashValue = formatCents(portfolio.cashCents);
  const profitCents = portfolio.holdings.reduce(
    (total, holding) => total + holding.unrealizedChangeCents,
    0,
  );
  document.querySelector('#cash-value').textContent = cashValue;
  document.querySelector('#header-cash').textContent = cashValue;
  document.querySelector('#profit-value').textContent = formatCents(profitCents);
  document.querySelector('#profit-value').classList.toggle(
    'negative',
    profitCents < 0,
  );
  document.querySelector('#credits-value').textContent = formatCents(
    portfolio.startingCashCents,
  );
  document.querySelector('#positions-value').textContent = formatCents(
    portfolio.holdingsValueCents,
  );

  if (portfolio.holdings.length === 0) {
    addEmptyRow(positionRows, 'No paper positions yet.', 5);
    return;
  }

  positionRows.replaceChildren();
  for (const holding of portfolio.holdings) {
    const row = document.createElement('tr');
    addCell(row, `${holding.symbol} — ${holding.name}`);
    addCell(row, quantityFormat.format(holding.quantityMilliShares / 1000));
    addCell(row, formatCents(holding.costBasisCents));
    addCell(row, formatCents(holding.marketValueCents));
    addCell(row, formatCents(holding.unrealizedChangeCents));
    positionRows.append(row);
  }
}

function renderTrades(trades) {
  if (trades.length === 0) {
    addEmptyRow(tradeRows, 'No paper trades yet.', 5);
    return;
  }

  tradeRows.replaceChildren();
  for (const trade of trades) {
    const row = document.createElement('tr');
    addCell(row, new Date(trade.createdAt).toLocaleString());
    addCell(row, trade.side.toUpperCase());
    addCell(row, trade.symbol);
    addCell(row, quantityFormat.format(trade.quantityMilliShares / 1000));
    addCell(row, formatCents(trade.totalCents));
    tradeRows.append(row);
  }
}

async function loadDashboard() {
  pageError.textContent = '';
  const [markets, portfolio, trades, account] = await Promise.all([
    apiRequest('/markets'),
    apiRequest('/portfolio'),
    apiRequest('/trades'),
    apiRequest('/auth/me'),
  ]);
  renderMarkets(markets.assets);
  renderPortfolio(portfolio);
  renderTrades(trades.trades);
  const initials = account.user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');
  const avatar = document.querySelector('#user-avatar');
  avatar.textContent = initials || 'D';
  avatar.setAttribute('aria-label', `${account.user.name} demo account`);
}

if (!getAccessToken()) {
  window.location.replace('/app/login.html');
} else {
  loadDashboard().catch((error) => {
    pageError.textContent = error.message;
  });
}

assetSelect.addEventListener('change', async () => {
  try {
    const markets = await apiRequest('/markets');
    updateSelectedPrice(markets.assets);
  } catch (error) {
    pageError.textContent = error.message;
  }
});

refreshButton.addEventListener('click', () => {
  loadDashboard().catch((error) => {
    pageError.textContent = error.message;
  });
});

tradeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  pageError.textContent = '';
  tradeMessage.textContent = '';
  tradeButton.disabled = true;

  try {
    const quantityMilliShares = parseQuantityMilliShares(
      tradeForm.elements.quantity.value,
    );
    const result = await apiRequest('/trades', {
      method: 'POST',
      body: {
        symbol: assetSelect.value,
        side: tradeForm.elements.side.value,
        quantityMilliShares,
      },
    });
    tradeMessage.textContent = `Paper trade recorded: ${formatCents(result.trade.totalCents)} in virtual credits.`;
    tradeForm.elements.quantity.value = '';
    await loadDashboard();
  } catch (error) {
    tradeMessage.textContent = error.message;
  } finally {
    tradeButton.disabled = false;
  }
});

document.querySelector('#signout-button').addEventListener('click', () => {
  clearAccessToken();
  window.location.replace('/app/login.html');
});

document.querySelectorAll('[data-demo-action]').forEach((button) => {
  button.addEventListener('click', () => {
    const message = demoActionMessages[button.dataset.demoAction];
    if (!message) {
      return;
    }

    dialogTitle.textContent = message.title;
    dialogMessage.textContent = message.message;
    demoDialog.showModal();
  });
});

document.querySelectorAll('.side-nav .nav-link[href^="#"]').forEach((link) => {
  link.addEventListener('click', () => {
    document
      .querySelectorAll('.side-nav .nav-link')
      .forEach((item) => item.classList.remove('active'));
    link.classList.add('active');
  });
});
