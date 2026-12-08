import { apiRequest } from './api.js';
import { loadAccountData, renderAccountProfile } from './account-nav.js';

const profileForm = document.querySelector('#profile-form');
const profileName = document.querySelector('#profile-name');
const profilePhone = document.querySelector('#profile-phone');
const profileStatus = document.querySelector('#profile-status');
const submitButton = profileForm.querySelector('button[type="submit"]');

async function loadProfile() {
  try {
    await loadAccountData();
  } catch (error) {
    profileStatus.textContent = error.message;
  }
}

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  profileStatus.textContent = '';
  submitButton.disabled = true;

  try {
    const account = await apiRequest('/auth/me', {
      method: 'PATCH',
      body: {
        name: profileName.value,
        phone: profilePhone.value,
      },
    });
    renderAccountProfile(account.user);
    profileStatus.textContent = 'Profile saved.';
  } catch (error) {
    profileStatus.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});

loadProfile();
