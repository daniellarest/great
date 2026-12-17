const TOKEN_KEY = 'ts_access_token';

function formatUsd(cents) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format((Number(cents) || 0) / 100);
}

async function refreshBalances() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;

  try {
    const response = await fetch('/api/portfolio', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return;
    const data = await response.json();

    const map = [
      ['wallet', data.walletBalanceCents ?? data.cashCents],
      ['balance', data.walletBalanceCents ?? data.cashCents],
      ['profit', data.profitEarnedCents],
      ['deposited', data.totalDepositedCents],
      ['active', data.activeInvestmentsCents],
      ['investment', data.activeInvestmentsCents],
    ];

    for (const [key, cents] of map) {
      document.querySelectorAll(`[data-balance="${key}"], [data-metric="${key}"]`).forEach((el) => {
        el.textContent = formatUsd(cents);
      });
    }
  } catch {
    // Ignore network errors on dashboard decoration.
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', refreshBalances);
} else {
  refreshBalances();
}
