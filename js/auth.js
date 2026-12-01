/**
 * StreamPulse Multi-User Authentication & Account Session Manager
 */

function updateUserAuthUI() {
  const user = state.user;
  const navName = document.getElementById('userNavDisplayName');
  const avatarInitials = document.getElementById('userAvatarInitials');
  const menuFullName = document.getElementById('userMenuFullName');
  const menuUsername = document.getElementById('userMenuUsername');
  const btnSignOut = document.getElementById('btnSignOutOption');
  const menuSignInText = document.getElementById('menuSignInText');
  const courseAccountName = document.getElementById('courseAccountName');
  const footerAccountText = document.getElementById('footerAccountText');

  if (user && user.username) {
    const displayName = user.displayName || user.username;
    const initial = displayName.trim().charAt(0).toUpperCase() || 'U';

    if (navName) navName.textContent = displayName;
    if (avatarInitials) avatarInitials.textContent = initial;
    if (menuFullName) menuFullName.textContent = displayName;
    if (menuUsername) menuUsername.textContent = `@${user.username} (Saved to Disk)`;
    if (btnSignOut) btnSignOut.classList.remove('hidden');
    if (menuSignInText) menuSignInText.textContent = 'Switch Account';
    if (courseAccountName) courseAccountName.textContent = `${displayName}'s Account`;
    if (footerAccountText) footerAccountText.textContent = `Signed in as @${user.username} (data/users/${user.username}.json)`;
  } else {
    if (navName) navName.textContent = 'Account';
    if (avatarInitials) avatarInitials.textContent = '?';
    if (menuFullName) menuFullName.textContent = 'Guest User';
    if (menuUsername) menuUsername.textContent = 'Not logged in (Local Mode)';
    if (btnSignOut) btnSignOut.classList.add('hidden');
    if (menuSignInText) menuSignInText.textContent = 'Sign In / Switch Account';
    if (courseAccountName) courseAccountName.textContent = 'Guest Account';
    if (footerAccountText) footerAccountText.textContent = 'Guest Mode (Saved to Disk & Local Storage)';
  }
}

async function checkAuthStatus() {
  const token = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
  if (!token) {
    state.authToken = null;
    state.user = null;
    updateUserAuthUI();
    return;
  }

  state.authToken = token;
  try {
    const cachedUser = localStorage.getItem(STORAGE_KEYS.AUTH_USER);
    if (cachedUser) state.user = JSON.parse(cachedUser);
  } catch (e) {}

  updateUserAuthUI();

  try {
    const res = await fetch(`${getApiBaseUrl()}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.ok) {
      const data = await res.json();
      if (data.authenticated && data.user) {
        state.user = data.user;
        localStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(data.user));
        updateUserAuthUI();
        await syncWithServer();
      } else {
        window.handleSignOut(false);
      }
    }
  } catch (err) {
    // Offline or server unreachable - keep cached credentials
  }
}

window.toggleUserMenu = function (force) {
  const dropdown = document.getElementById('userMenuDropdown');
  if (!dropdown) return;
  if (typeof force === 'boolean') {
    dropdown.classList.toggle('hidden', !force);
  } else {
    dropdown.classList.toggle('hidden');
  }
};

window.openAuthModal = function (tab = 'login') {
  window.toggleUserMenu(false);
  const modal = document.getElementById('modalAuth');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  window.switchAuthTab(tab);
  refreshIcons();
};

window.closeAuthModal = function () {
  const modal = document.getElementById('modalAuth');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.getElementById('loginErrorMsg')?.classList.add('hidden');
  document.getElementById('regErrorMsg')?.classList.add('hidden');
};

window.switchAuthTab = function (tab) {
  const formSignIn = document.getElementById('formSignIn');
  const formRegister = document.getElementById('formRegister');
  const tabLogin = document.getElementById('authTabLogin');
  const tabRegister = document.getElementById('authTabRegister');
  const title = document.getElementById('authModalTitle');

  document.getElementById('loginErrorMsg')?.classList.add('hidden');
  document.getElementById('regErrorMsg')?.classList.add('hidden');

  if (tab === 'login') {
    formSignIn?.classList.remove('hidden');
    formRegister?.classList.add('hidden');
    tabLogin?.classList.add('bg-indigo-600', 'text-white');
    tabLogin?.classList.remove('text-slate-400');
    tabRegister?.classList.remove('bg-indigo-600', 'text-white');
    tabRegister?.classList.add('text-slate-400');
    if (title) title.textContent = 'Sign In to StreamPulse';
    setTimeout(() => document.getElementById('authLoginUsername')?.focus(), 50);
  } else {
    formSignIn?.classList.add('hidden');
    formRegister?.classList.remove('hidden');
    tabRegister?.classList.add('bg-indigo-600', 'text-white');
    tabRegister?.classList.remove('text-slate-400');
    tabLogin?.classList.remove('bg-indigo-600', 'text-white');
    tabLogin?.classList.add('text-slate-400');
    if (title) title.textContent = 'Create New Clean Account';
    setTimeout(() => document.getElementById('authRegDisplayName')?.focus(), 50);
  }
};

window.submitSignIn = async function () {
  const uInput = document.getElementById('authLoginUsername');
  const pInput = document.getElementById('authLoginPassword');
  const errCard = document.getElementById('loginErrorMsg');
  const errText = document.getElementById('loginErrorText');
  const btn = document.getElementById('btnSubmitLogin');
  const btnText = document.getElementById('btnSubmitLoginText');

  const username = uInput?.value?.trim() || '';
  const password = pInput?.value || '';

  if (!username || !password) {
    if (errCard && errText) {
      errText.textContent = 'Please enter both username and password';
      errCard.classList.remove('hidden');
    }
    return;
  }

  try {
    if (btn) btn.disabled = true;
    if (btnText) btnText.textContent = 'Signing in...';
    if (errCard) errCard.classList.add('hidden');

    const res = await fetch(`${getApiBaseUrl()}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Invalid username or password.');
    }

    state.authToken = data.token;
    state.user = data.user;
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, data.token);
    localStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(data.user));

    if (data.state) {
      applyServerState(data.state);
    }

    if (uInput) uInput.value = '';
    if (pInput) pInput.value = '';

    window.closeAuthModal();
    updateUserAuthUI();
    renderAll();
    showToast(`Welcome back, ${data.user.displayName}! Loaded your progress.`, 'success');
  } catch (err) {
    if (errCard && errText) {
      errText.textContent = err.message || 'Login failed';
      errCard.classList.remove('hidden');
    }
  } finally {
    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = 'Sign In & Load Progress';
    refreshIcons();
  }
};

window.submitRegister = async function () {
  const dInput = document.getElementById('authRegDisplayName');
  const uInput = document.getElementById('authRegUsername');
  const pInput = document.getElementById('authRegPassword');
  const cInput = document.getElementById('authRegConfirmPassword');
  const errCard = document.getElementById('regErrorMsg');
  const errText = document.getElementById('regErrorText');
  const btn = document.getElementById('btnSubmitRegister');
  const btnText = document.getElementById('btnSubmitRegisterText');

  const displayName = dInput?.value?.trim() || '';
  const username = uInput?.value?.trim() || '';
  const password = pInput?.value || '';
  const confirmPassword = cInput?.value || '';

  const showError = (msg) => {
    if (errCard && errText) {
      errText.textContent = msg;
      errCard.classList.remove('hidden');
    }
  };

  if (!displayName || !username || !password) return showError('Please fill out all required fields.');
  if (username.length < 3) return showError('Username must be at least 3 characters.');
  if (password.length < 4) return showError('Password must be at least 4 characters.');
  if (password !== confirmPassword) return showError('Passwords do not match. Please re-type.');

  try {
    if (btn) btn.disabled = true;
    if (btnText) btnText.textContent = 'Creating account...';
    if (errCard) errCard.classList.add('hidden');

    const res = await fetch(`${getApiBaseUrl()}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, username, password }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Registration failed.');
    }

    state.authToken = data.token;
    state.user = data.user;
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, data.token);
    localStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(data.user));

    if (data.state) {
      applyServerState(data.state);
    }

    if (dInput) dInput.value = '';
    if (uInput) uInput.value = '';
    if (pInput) pInput.value = '';
    if (cInput) cInput.value = '';

    window.closeAuthModal();
    updateUserAuthUI();
    renderAll();
    showToast(`Account created for ${data.user.displayName}! Clean 0% starting progress.`, 'success');
  } catch (err) {
    showError(err.message || 'Registration failed');
  } finally {
    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = 'Create Clean Account (Starts at 0%)';
    refreshIcons();
  }
};

window.handleSignOut = async function (notify = true) {
  window.toggleUserMenu(false);
  try {
    if (state.authToken) {
      fetch(`${getApiBaseUrl()}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${state.authToken}` },
      }).catch(() => {});
    }
  } catch (e) {}

  state.authToken = null;
  state.user = null;
  localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.AUTH_USER);

  state.courses = JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  state.dailyLogs = {};
  state.activeCourseId = state.courses[0]?.id;
  cacheStateLocally();

  updateUserAuthUI();
  renderAll();
  if (notify) showToast('Signed out. Switched to Guest Mode.', 'info');
};
