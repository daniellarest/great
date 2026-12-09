import { apiRequest, clearAccessToken, getAccessToken } from './api.js';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
let accountDataRequest;

export function renderAccountProfile(user) {
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('');
  document.querySelectorAll('[data-account-avatar]').forEach((avatar) => {
    avatar.textContent = avatar.dataset.accountAvatar === 'first' ? initials[0] || '?' : initials || '?';
  });
  document.querySelectorAll('[data-profile-name]').forEach((input) => { input.value = user.name; });
  document.querySelectorAll('[data-profile-email]').forEach((input) => { input.value = user.email; });
  document.querySelectorAll('[data-profile-phone]').forEach((input) => { input.value = user.phone ?? ''; });
}

function renderMetricCards(portfolio) {
  const fields = {
    'Wallet Balance': portfolio.walletBalanceCents ?? portfolio.cashCents ?? 0,
    'Profit Earned': portfolio.profitEarnedCents ?? 0,
    'Total Deposited': portfolio.totalDepositedCents ?? 0,
    'Active Investments': portfolio.activeInvestmentsCents ?? 0,
  };

  for (const [label, cents] of Object.entries(fields)) {
    const card = [...document.querySelectorAll('main .grid > div')].find((item) =>
      [...item.children].some((child) => child.textContent.trim() === label),
    );
    if (!card) continue;
    const value = [...card.children].find((child) => child.classList.contains('text-2xl'));
    if (value) value.textContent = money.format(Number(cents) / 100);
  }

  document.querySelectorAll('[data-account-balance]').forEach((element) => {
    element.textContent = money.format(Number(fields['Wallet Balance']) / 100);
  });
}

function showAccountError(error) {
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  notice.textContent = `Could not load account data: ${error.message}`;
  notice.style.cssText = 'position:fixed;top:1rem;left:1rem;right:1rem;z-index:10000;padding:1rem;border:1px solid #ef4444;border-radius:.75rem;background:#1f2937;color:#fff;text-align:center';
  document.body.append(notice);
}

export function loadAccountData() {
  if (!getAccessToken()) {
    window.location.replace('/app/login.html');
    return Promise.resolve(null);
  }

  if (!accountDataRequest) {
    accountDataRequest = Promise.all([
      apiRequest('/auth/me'),
      apiRequest('/portfolio'),
    ]).then(([account, portfolio]) => {
      renderAccountProfile(account.user);
      renderMetricCards(portfolio);
      return { user: account.user, portfolio };
    }).catch((error) => {
      showAccountError(error);
      throw error;
    });
  }
  return accountDataRequest;
}

document.querySelectorAll('[data-account-logout]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    clearAccessToken();
    window.location.assign('/app/login.html');
  });
});

loadAccountData().catch((error) => {
  console.error('Dashboard account data failed to load.', error);
});
