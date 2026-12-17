import { saveAccessToken } from './api.js';

const TOKEN_KEY = 'ts_access_token';
const USER_KEY = 'ts_user';

const form = document.getElementById('login-form');
const errorEl = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-button');

function setError(message) {
  if (errorEl) errorEl.textContent = message || '';
}

function centsToDollars(cents) {
  return (Number(cents) || 0) / 100;
}

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setError('');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in…';
  }

  const email = form.email.value.trim().toLowerCase();
  const password = form.password.value;

  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Invalid email or password.');
    }

    saveAccessToken(data.accessToken);
    localStorage.setItem(TOKEN_KEY, data.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user || {}));

    const isAdmin = (data.user?.email || '').toLowerCase() === 'admin@tesla.com';
    window.location.href = isAdmin ? 'admin.html' : '../dashboard.html';
  } catch (err) {
    setError(err.message || 'Unable to sign in. Please try again.');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  }
});
