import { saveAccessToken } from './api.js';

const TOKEN_KEY = 'ts_access_token';
const USER_KEY = 'ts_user';

const form = document.getElementById('register-form');
const errorEl = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-button');

function setError(message) {
  if (errorEl) errorEl.textContent = message || '';
}

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setError('');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account…';
  }

  const name = form.full_name.value.trim();
  const email = form.email.value.trim().toLowerCase();
  const password = form.password.value;
  const phoneLocal = (form.phone?.value || '').trim();
  const country = form.phone_country_code?.value || '';
  const phone = phoneLocal ? `${country}${phoneLocal.replace(/\s+/g, '')}` : '';
  const referralCode = (form.ref?.value || '').trim();

  try {
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, phone, referralCode }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Unable to create account.');
    }

    saveAccessToken(data.accessToken);
    localStorage.setItem(TOKEN_KEY, data.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user || {}));
    window.location.href = '../dashboard.html';
  } catch (err) {
    setError(err.message || 'Unable to create account. Please try again.');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
    }
  }
});
