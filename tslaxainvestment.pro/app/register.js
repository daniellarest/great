import { apiRequest, saveAccessToken } from './api.js';

const form = document.querySelector('#register-form');
const errorMessage = document.querySelector('#form-error');
const submitButton = document.querySelector('#submit-button');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.textContent = '';
  submitButton.disabled = true;

  try {
    const formData = new FormData(form);
    const result = await apiRequest('/auth/register', {
      method: 'POST',
      body: {
        name: formData.get('full_name'),
        email: formData.get('email'),
        password: formData.get('password'),
        phone: formData.get('phone'),
        referralCode: formData.get('ref'),
      },
    });
    saveAccessToken(result.accessToken);
    window.location.assign('/app/dashboard.html');
  } catch (error) {
    errorMessage.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});
