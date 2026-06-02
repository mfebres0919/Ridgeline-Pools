document.addEventListener('DOMContentLoaded', () => {

  // ============================================================
  // ELEMENT REFS
  // ============================================================
  const signupForm   = document.getElementById('js-signup-form');
  const firstNameEl  = document.getElementById('first-name');
  const lastNameEl   = document.getElementById('last-name');
  const emailInput   = document.getElementById('email');
  const pwInput      = document.getElementById('password');
  const submitBtn    = document.getElementById('js-submit-btn');
  const btnText      = submitBtn?.querySelector('.btn-primary__text');
  const btnSpinner   = submitBtn?.querySelector('.btn-primary__spinner');
  const errorMsg     = document.getElementById('js-error-msg');
  const errorText    = document.getElementById('js-error-text');
  const successMsg   = document.getElementById('js-success-msg');
  const successText  = document.getElementById('js-success-text');
  const togglePwBtn  = document.getElementById('js-toggle-pw');
  const googleBtn    = document.getElementById('js-google-btn');
  const microsoftBtn = document.getElementById('js-microsoft-btn');

  if (!signupForm) return;

  // ============================================================
  // PASSWORD VISIBILITY TOGGLE
  // ============================================================
  if (togglePwBtn) {
    togglePwBtn.addEventListener('click', () => {
      const isPassword = pwInput.type === 'password';
      pwInput.type = isPassword ? 'text' : 'password';

      const eyeIcon    = togglePwBtn.querySelector('.icon--eye');
      const eyeOffIcon = togglePwBtn.querySelector('.icon--eye-off');

      if (eyeIcon)    eyeIcon.style.display    = isPassword ? 'none' : '';
      if (eyeOffIcon) eyeOffIcon.style.display = isPassword ? ''     : 'none';
    });
  }

  // ============================================================
  // OAUTH — GOOGLE
  // ============================================================
  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: new URL('dashboard.html', window.location.href).href },
      });
      if (error) showError('Google sign-up isn’t enabled yet. Turn it on in Supabase → Auth → Providers → Google.');
    });
  }

  // ============================================================
  // OAUTH — MICROSOFT (OUTLOOK)
  // ============================================================
  if (microsoftBtn) {
    microsoftBtn.addEventListener('click', async () => {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'azure',
        options: { redirectTo: new URL('dashboard.html', window.location.href).href },
      });
      if (error) showError('Microsoft sign-up isn’t enabled yet. Turn it on in Supabase → Auth → Providers → Azure.');
    });
  }

  // ============================================================
  // FORM SUBMISSION
  // ============================================================
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const firstName = firstNameEl?.value.trim();
    const lastName  = lastNameEl?.value.trim();
    const email     = emailInput?.value.trim();
    const password  = pwInput?.value;

    // Validation
    if (!firstName || !lastName) {
      showError('Please enter your first and last name.');
      return;
    }

    if (!email || !isValidEmail(email)) {
      showError('Please enter a valid email address.');
      markInputError(emailInput);
      return;
    }

    if (!password || password.length < 8) {
      showError('Password must be at least 8 characters.');
      markInputError(pwInput);
      return;
    }

    setLoading(true);
    hideError();
    hideSuccess();

    try {

      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { first_name: firstName, last_name: lastName } },
      });
      if (error) throw error;

      if (data.session) {
        // "Confirm email" is OFF in Supabase — the user is signed in right away
        window.location.href = 'dashboard.html';
      } else {
        // "Confirm email" is ON — Supabase sent a confirmation link
        showSuccess(`Account created! Check ${email} to confirm, then sign in.`);
        signupForm.reset();
      }

    } catch (err) {
      showError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  });

  // ============================================================
  // CLEAR ERROR STATE ON INPUT
  // ============================================================
  [firstNameEl, lastNameEl, emailInput, pwInput].forEach(input => {
    if (!input) return;
    input.addEventListener('input', () => {
      clearInputError(input);
      hideError();
    });
  });

  // ============================================================
  // HELPERS
  // ============================================================

  function setLoading(isLoading) {
    if (!submitBtn || !btnText || !btnSpinner) return;
    submitBtn.disabled = isLoading;
    btnText.textContent = isLoading ? 'Creating account…' : 'Create account';
    btnSpinner.hidden = !isLoading;
  }

  function showError(message) {
    if (!errorMsg || !errorText) return;
    errorText.textContent = message;
    errorMsg.hidden = false;
    successMsg && (successMsg.hidden = true);
  }

  function hideError() {
    if (!errorMsg) return;
    errorMsg.hidden = true;
  }

  function showSuccess(message) {
    if (!successMsg || !successText) return;
    successText.textContent = message;
    successMsg.hidden = false;
    errorMsg && (errorMsg.hidden = true);
  }

  function hideSuccess() {
    if (!successMsg) return;
    successMsg.hidden = true;
  }

  function markInputError(input) {
    if (!input) return;
    input.classList.add('is-error');
  }

  function clearInputError(input) {
    if (!input) return;
    input.classList.remove('is-error');
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function simulateDelay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

});
