const TOKEN_KEY = 'ts_access_token';
const USER_KEY = 'ts_user';

const token = localStorage.getItem(TOKEN_KEY);
const storedUser = (() => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
})();

if (!token) {
  window.location.href = 'login.html';
}

const adminEmailEl = document.getElementById('admin-email');
const statusEl = document.getElementById('status');
const usersBody = document.getElementById('users-body');
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const logoutBtn = document.getElementById('logout-btn');
const dialog = document.getElementById('edit-dialog');
const editForm = document.getElementById('edit-form');
const editError = document.getElementById('edit-error');

if (adminEmailEl && storedUser?.email) {
  adminEmailEl.textContent = storedUser.email;
}

function dollars(cents) {
  return ((Number(cents) || 0) / 100).toFixed(2);
}

function toCents(value) {
  const n = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Enter a valid non-negative amount.');
  return n;
}

function authHeaders() {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

function setStatus(message, isError = false) {
  if (!statusEl) return;
  statusEl.textContent = message || '';
  statusEl.className = `text-sm mb-4 ${isError ? 'text-red-400' : 'text-white/50'}`;
}

async function loadUsers(query = '') {
  setStatus('Loading users…');
  usersBody.innerHTML = '';
  try {
    const url = new URL('/api/admin/users', window.location.origin);
    if (query) url.searchParams.set('q', query);
    const response = await fetch(url, { headers: authHeaders() });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.location.href = 'login.html';
      return;
    }
    if (!response.ok) {
      throw new Error(data.error || 'Failed to load users.');
    }

    setStatus(`${data.total ?? data.users?.length ?? 0} user(s)`);
    for (const user of data.users || []) {
      const tr = document.createElement('tr');
      tr.className = 'hover:bg-white/[0.02]';
      tr.innerHTML = `
        <td class="px-4 py-3">
          <div class="font-medium">${escapeHtml(user.name || '—')}</div>
          <div class="text-white/40 text-xs">${escapeHtml(user.email || '')}</div>
        </td>
        <td class="px-4 py-3">$${dollars(user.walletBalanceCents)}</td>
        <td class="px-4 py-3">$${dollars(user.profitEarnedCents)}</td>
        <td class="px-4 py-3">$${dollars(user.totalDepositedCents)}</td>
        <td class="px-4 py-3">$${dollars(user.activeInvestmentsCents)}</td>
        <td class="px-4 py-3 text-right">
          <button type="button" class="text-red-400 hover:text-red-300 text-xs font-medium edit-btn">Edit</button>
        </td>
      `;
      tr.querySelector('.edit-btn')?.addEventListener('click', () => openEdit(user));
      usersBody.appendChild(tr);
    }
  } catch (err) {
    setStatus(err.message || 'Failed to load users.', true);
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openEdit(user) {
  document.getElementById('edit-user-id').value = user.id;
  document.getElementById('edit-user-label').textContent = `${user.name} · ${user.email}`;
  document.getElementById('edit-wallet').value = dollars(user.walletBalanceCents);
  document.getElementById('edit-profit').value = dollars(user.profitEarnedCents);
  document.getElementById('edit-deposited').value = dollars(user.totalDepositedCents);
  document.getElementById('edit-active').value = dollars(user.activeInvestmentsCents);
  document.getElementById('edit-reason').value = '';
  editError.textContent = '';
  dialog?.showModal();
}

document.getElementById('edit-cancel')?.addEventListener('click', () => dialog?.close());

editForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  editError.textContent = '';
  const userId = document.getElementById('edit-user-id').value;
  const reason = document.getElementById('edit-reason').value.trim();
  const saveBtn = document.getElementById('edit-save');
  try {
    const body = {
      walletBalanceCents: toCents(document.getElementById('edit-wallet').value),
      profitEarnedCents: toCents(document.getElementById('edit-profit').value),
      totalDepositedCents: toCents(document.getElementById('edit-deposited').value),
      activeInvestmentsCents: toCents(document.getElementById('edit-active').value),
      reason,
    };
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
    }
    const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/balances`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to update balances.');
    }
    dialog?.close();
    setStatus('Balances updated.');
    await loadUsers(searchInput?.value.trim() || '');
  } catch (err) {
    editError.textContent = err.message || 'Update failed.';
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save';
    }
  }
});

searchBtn?.addEventListener('click', () => loadUsers(searchInput?.value.trim() || ''));
searchInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadUsers(searchInput.value.trim() || '');
});

logoutBtn?.addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  window.location.href = 'login.html';
});

loadUsers();
