
(() => {
  'use strict';

  const cfg = window.ERP_CONFIG || {};

  const configured =
    window.supabase &&
    cfg.SUPABASE_URL &&
    !cfg.SUPABASE_URL.startsWith('PASTE_') &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_ANON_KEY.startsWith('PASTE_');

  const notice = document.getElementById('authNotice');

  function showNotice(message, type = 'error') {
    if (!notice) return;
    notice.textContent = message;
    notice.className = `notice ${type}`;
  }

  function clearNotice() {
    if (!notice) return;
    notice.textContent = '';
    notice.className = 'notice';
  }

  function showSection(sectionName) {
    ['loginSection', 'resetSection', 'recoverySection'].forEach(id => {
      const section = document.getElementById(id);
      if (section) {
        section.classList.toggle('hidden', id !== sectionName);
      }
    });
    clearNotice();
  }

  function setButton(button, busy, busyText, normalText) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? busyText : normalText;
  }

  if (!configured) {
    showNotice(
      'Supabase configuration is missing. Please check config.js.',
      'error'
    );
    return;
  }

  const db = window.supabase.createClient(
    cfg.SUPABASE_URL,
    cfg.SUPABASE_ANON_KEY
  );

  let recoveryMode =
    new URLSearchParams(window.location.hash.substring(1))
      .get('type') === 'recovery';

  // Login form
  const loginForm = document.getElementById('loginForm');
  const loginButton = document.getElementById('loginButton');

  loginForm?.addEventListener('submit', async event => {
    event.preventDefault();
    clearNotice();

    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    setButton(loginButton, true, 'Signing In...', 'Sign In');

    try {
      const { error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      showNotice('Sign-in successful. Opening dashboard...', 'success');
      window.location.replace('index.html');
    } catch (error) {
      showNotice(error.message || 'Unable to sign in.', 'error');
      setButton(loginButton, false, 'Signing In...', 'Sign In');
    }
  });

  // Show forgot-password section
  document.getElementById('showForgotPassword')
    ?.addEventListener('click', () => {
      const loginEmail = document.getElementById('loginEmail');
      const resetEmail = document.getElementById('resetEmail');

      if (loginEmail?.value) {
        resetEmail.value = loginEmail.value;
      }

      showSection('resetSection');
    });

  // Return to login section
  document.getElementById('cancelForgotPassword')
    ?.addEventListener('click', () => {
      showSection('loginSection');
    });

  // Request password reset email
  const resetForm = document.getElementById('resetRequestForm');
  const resetButton = document.getElementById('resetButton');

  resetForm?.addEventListener('submit', async event => {
    event.preventDefault();
    clearNotice();

    const email = document.getElementById('resetEmail').value.trim();

    setButton(resetButton, true, 'Sending...', 'Send Reset Link');

    try {
      const redirectTo = new URL(
        'login.html',
        window.location.href
      ).href;

      const { error } = await db.auth.resetPasswordForEmail(email, {
        redirectTo
      });

      if (error) throw error;

      showNotice(
        'If this email is registered, a password reset link will be sent. Please check your inbox.',
        'success'
      );
    } catch (error) {
      showNotice(error.message || 'Unable to send reset email.', 'error');
    } finally {
      setButton(resetButton, false, 'Sending...', 'Send Reset Link');
    }
  });

  // Complete password recovery
  const recoveryForm = document.getElementById('recoveryForm');
  const recoveryButton = document.getElementById('recoveryButton');

  recoveryForm?.addEventListener('submit', async event => {
    event.preventDefault();
    clearNotice();

    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;

    if (newPassword.length < 6) {
      showNotice('Password must contain at least 6 characters.', 'error');
      return;
    }

    if (newPassword !== confirmPassword) {
      showNotice('The passwords do not match.', 'error');
      return;
    }

    setButton(
      recoveryButton,
      true,
      'Updating...',
      'Update Password'
    );

    try {
      const { data, error: sessionError } = await db.auth.getSession();

      if (sessionError) throw sessionError;

      if (!data.session) {
        throw new Error(
          'Your recovery session has expired. Please request a new password reset link.'
        );
      }

      const { error } = await db.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      await db.auth.signOut();

      recoveryMode = false;
      window.history.replaceState(
        null,
        document.title,
        window.location.pathname
      );

      recoveryForm.reset();
      showSection('loginSection');
      showNotice(
        'Password updated successfully. You can now sign in with your new password.',
        'success'
      );
    } catch (error) {
      showNotice(error.message || 'Unable to update password.', 'error');
    } finally {
      setButton(
        recoveryButton,
        false,
        'Updating...',
        'Update Password'
      );
    }
  });

  // Respond to Supabase authentication events
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      recoveryMode = true;
      showSection('recoverySection');
      return;
    }

    if (
      session &&
      !recoveryMode &&
      (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')
    ) {
      window.location.replace('index.html');
    }
  });

  // Check whether a user already has an active session
  async function checkExistingSession() {
    try {
      const { data, error } = await db.auth.getSession();

      if (error) throw error;

      if (recoveryMode) {
        showSection('recoverySection');
        return;
      }

      if (data.session) {
        window.location.replace('index.html');
        return;
      }

      showSection('loginSection');
    } catch (error) {
      showNotice(
        error.message || 'Unable to check your sign-in session.',
        'error'
      );
    }
  }

  checkExistingSession();

})();
