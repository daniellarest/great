const token = sessionStorage.getItem('paperTradingDemoToken');
if (!token) {
  window.location.replace('/app/login.html');
} else {
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const cardValues = {
    'Wallet Balance': 'walletBalanceCents',
    'Profit Earned': 'profitEarnedCents',
    'Total Deposited': 'totalDepositedCents',
    'Active Investments': 'activeInvestmentsCents',
  };

  fetch('/api/portfolio', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
    .then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `Could not load balance data (${response.status}).`);
      for (const [label, field] of Object.entries(cardValues)) {
        const card = [...document.querySelectorAll('main .grid > div')].find((item) =>
          [...item.children].some((child) => child.textContent.trim() === label),
        );
        const value = card && [...card.children].find((child) => child.classList.contains('text-2xl'));
        if (value) value.textContent = money.format(Number(data[field] || 0) / 100);
      }
    })
    .catch((error) => console.error('Dashboard balance metrics failed to load.', error));
}
