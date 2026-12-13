/**
 * DeepStudy Multi-User Authentication & Session Manager
 */

const fs = require('fs');
const crypto = require('crypto');
const { URL } = require('url');
const { ACCOUNTS_FILE, SESSIONS_FILE, readJsonBody, sendJson } = require('./config');
const { loadUserProgress, saveUserProgress, getNewAccountDefaultState, normalizeUsername } = require('./storage');

const activeSessions = new Map();

function loadSessions() {
  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf-8'));
      const now = Date.now();
      for (const [token, sess] of Object.entries(data)) {
        if (sess && sess.expiresAt > now) {
          activeSessions.set(token, sess);
        }
      }
      console.log(`Loaded ${activeSessions.size} active sessions from disk.`);
    }
  } catch (e) {
    console.error('Error loading sessions.json:', e.message);
  }
}

function saveSessions() {
  try {
    const obj = {};
    const now = Date.now();
    for (const [token, sess] of activeSessions.entries()) {
      if (sess && sess.expiresAt > now) obj[token] = sess;
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error saving sessions.json:', e.message);
  }
}

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('hex');
}

function loadAccounts() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const accs = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf-8'));
      if (accs.zerksess && !accs.zerksees) accs.zerksees = { ...accs.zerksess };
      return accs;
    }
  } catch (e) {
    console.error('Error loading accounts.json:', e.message);
  }
  return {};
}

function saveAccounts(accounts) {
  try {
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error saving accounts.json:', e.message);
  }
}

function getSessionUser(req) {
  const authHeader = req.headers['authorization'];
  let token = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else {
    try {
      const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      token = u.searchParams.get('token');
    } catch (e) {}
  }

  if (token && activeSessions.has(token)) {
    const sess = activeSessions.get(token);
    if (sess.expiresAt > Date.now()) return sess;
    activeSessions.delete(token);
    saveSessions();
  }
  return null;
}

async function handleAuthRoutes(pathname, req, res) {
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    try {
      const { username, password, displayName } = await readJsonBody(req);
      const cleanUser = (username || '').toLowerCase().trim();
      const cleanPass = (password || '').trim();
      const cleanName = (displayName || username || '').trim();

      if (!cleanUser || cleanUser.length < 3) {
        return sendJson(res, 400, { success: false, error: 'Username must be at least 3 characters' });
      }
      if (!cleanPass || cleanPass.length < 4) {
        return sendJson(res, 400, { success: false, error: 'Password must be at least 4 characters' });
      }

      const accounts = loadAccounts();
      if (accounts[cleanUser]) {
        return sendJson(res, 409, { success: false, error: 'Username is already taken' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPassword(cleanPass, salt);
      accounts[cleanUser] = { username: cleanUser, displayName: cleanName, salt, hash, createdAt: new Date().toISOString() };
      saveAccounts(accounts);

      const initState = getNewAccountDefaultState(cleanName);
      initState.activeCourseId = initState.courses[0].id;
      saveUserProgress(cleanUser, initState);

      const token = crypto.randomBytes(32).toString('hex');
      activeSessions.set(token, { username: cleanUser, displayName: cleanName, expiresAt: Date.now() + 30 * 86400000 });
      saveSessions();

      return sendJson(res, 200, {
        success: true,
        token,
        user: { username: cleanUser, displayName: cleanName },
        state: initState,
      });
    } catch (e) {
      return sendJson(res, 500, { success: false, error: e.message });
    }
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const { username, password } = await readJsonBody(req);
      const rawUser = (username || '').toLowerCase().trim();
      const cleanPass = (password || '').trim();
      const normUser = normalizeUsername(rawUser);

      const accounts = loadAccounts();
      const account = accounts[rawUser] || accounts[normUser];
      if (!account || hashPassword(cleanPass, account.salt) !== account.hash) {
        return sendJson(res, 401, { success: false, error: 'Invalid username or password' });
      }

      const canonicalUser = account.username || normUser;
      const token = crypto.randomBytes(32).toString('hex');
      activeSessions.set(token, { username: canonicalUser, displayName: account.displayName, expiresAt: Date.now() + 30 * 86400000 });
      saveSessions();

      const userState = loadUserProgress(canonicalUser) || getNewAccountDefaultState(account.displayName);
      return sendJson(res, 200, {
        success: true,
        token,
        user: { username: canonicalUser, displayName: account.displayName },
        state: userState,
      });
    } catch (e) {
      return sendJson(res, 500, { success: false, error: e.message });
    }
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const session = getSessionUser(req);
    if (!session) return sendJson(res, 401, { authenticated: false });
    return sendJson(res, 200, { authenticated: true, user: { username: session.username, displayName: session.displayName } });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      activeSessions.delete(authHeader.substring(7).trim());
      saveSessions();
    }
    return sendJson(res, 200, { success: true });
  }

  return false;
}

loadSessions();

module.exports = {
  getSessionUser,
  handleAuthRoutes,
};
