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
    const localPhone = String(formData.get('phone') || '').trim();
    const phoneDigits = localPhone.replace(/\D/g, '');
    const callingCode = formData.get('phone_country_code') || '+1';
    const phone = phoneDigits ? `${callingCode}${phoneDigits}` : '';

    if (localPhone && (phoneDigits.length < 4 || phoneDigits.length > 14)) {
      throw new Error('Enter a valid phone number.');
    }

    const result = await apiRequest('/auth/register', {
      method: 'POST',
      body: {
        name: formData.get('full_name'),
        email: formData.get('email'),
        password: formData.get('password'),
        phone,
        referralCode: formData.get('ref'),
      },
    });
    saveAccessToken(result.accessToken);
    window.location.assign('/dashboard.html');
  } catch (error) {
    errorMessage.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});
