document.addEventListener('DOMContentLoaded', () => {

  // ============================================================
  // ELEMENT REFS
  // ============================================================
  const loginForm   = document.getElementById('js-login-form');
  const emailInput  = document.getElementById('email');
  const pwInput     = document.getElementById('password');
  const submitBtn   = document.getElementById('js-submit-btn');
  const btnText     = submitBtn?.querySelector('.btn-primary__text');
  const btnSpinner  = submitBtn?.querySelector('.btn-primary__spinner');
  const errorMsg    = document.getElementById('js-error-msg');
  const errorText   = document.getElementById('js-error-text');
  const togglePwBtn  = document.getElementById('js-toggle-pw');
  const forgotLink   = document.getElementById('js-forgot-link');
  const googleBtn    = document.getElementById('js-google-btn');
  const microsoftBtn = document.getElementById('js-microsoft-btn');

  if (!loginForm) return;

  // ============================================================
  // PASSWORD VISIBILITY TOGGLE
  // ============================================================
  if (togglePwBtn) {
    togglePwBtn.addEventListener('click', () => {
      const isPassword = pwInput.type === 'password';
      pwInput.type = isPassword ? 'text' : 'password';

      const eyeIcon    = togglePwBtn.querySelector('.icon--eye');
      const eyeOffIcon = togglePwBtn.querySelector('.icon--eye-off');

      if (eyeIcon)    eyeIcon.style.display    = isPassword ? 'none'  : '';
      if (eyeOffIcon) eyeOffIcon.style.display = isPassword ? ''      : 'none';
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
      // This only errors if the Google provider isn't enabled in Supabase yet
      if (error) showError('Google sign-in isn’t enabled yet. Turn it on in Supabase → Auth → Providers → Google.');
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
      // This only errors if the Azure provider isn't enabled in Supabase yet
      if (error) showError('Microsoft sign-in isn’t enabled yet. Turn it on in Supabase → Auth → Providers → Azure.');
    });
  }

  // ============================================================
  // FORGOT PASSWORD LINK
  // ============================================================
  if (forgotLink) {
    forgotLink.addEventListener('click', async (e) => {
      e.preventDefault();
      const email = emailInput?.value.trim();
      if (!email || !isValidEmail(email)) {
        showError('Enter your email address above first, then click “Forgot password?”.');
        markInputError(emailInput);
        return;
      }
      const { error } = await sb.auth.resetPasswordForEmail(email);
      if (error) {
        showError(error.message);
      } else {
        // Reuse the alert area to confirm — Supabase sends the reset email
        showError(`If an account exists for ${email}, a password reset link is on its way.`);
      }
    });
  }

  // ============================================================
  // FORM SUBMISSION
  // ============================================================
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email    = emailInput?.value.trim();
    const password = pwInput?.value;

    // Basic client-side validation
    if (!email || !password) {
      showError('Please enter your email and password.');
      return;
    }

    if (!isValidEmail(email)) {
      showError('Please enter a valid email address.');
      markInputError(emailInput);
      return;
    }

    setLoading(true);
    hideError();

    try {

      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;

      // Route by role: admins (contractors) manage projects, clients view theirs.
      // is_admin() is a SECURITY DEFINER function in the database.
      const { data: isAdmin } = await sb.rpc('is_admin');
      window.location.href = isAdmin ? 'admin.html' : 'dashboard.html';

    } catch (err) {
      showError(err.message || 'Something went wrong. Please try again.');
      markInputError(emailInput);
      markInputError(pwInput);
    } finally {
      setLoading(false);
    }
  });

  // ============================================================
  // CLEAR ERROR STATE ON INPUT
  // ============================================================
  [emailInput, pwInput].forEach(input => {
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
    btnText.textContent = isLoading ? 'Signing in…' : 'Sign in';
    btnSpinner.hidden = !isLoading;
  }

  function showError(message) {
    if (!errorMsg || !errorText) return;
    errorText.textContent = message;
    errorMsg.hidden = false;
  }

  function hideError() {
    if (!errorMsg) return;
    errorMsg.hidden = true;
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
