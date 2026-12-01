/**
 * StreamPulse Web Server, Authentication Engine & YouTube Metadata API
 * Zero-dependency Node.js HTTP Server with Multi-User Support
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

// Optional warm backend OCR with tesseract.js
let tesseractJs = null;
try {
  tesseractJs = require('tesseract.js');
} catch (e) {
  console.warn('[OCR] tesseract.js not found in Node modules, fallback will be used');
}

let warmOcrWorker = null;
let warmOcrWorkerInitPromise = null;

function serverExtractPdfPageInfo(rawText, expectedTotal = 0) {
  if (!rawText) return { pageNumber: null, totalPages: null };
  const cleaned = rawText
    .replace(/[|]/g, '/')
    .replace(/[oO](?=\d)|(?<=\d)[oO]/g, '0')
    .replace(/[lI](?=\d)|(?<=\d)[lI]/g, '1');

  // 1. High-confidence fraction match: "14 / 85", "14 of 85", "14/85"
  const fractionMatches = [...cleaned.matchAll(/\b(\d{1,4})\s*(?:\/|of)\s*(\d{1,4})\b/gi)];
  for (const m of fractionMatches) {
    const p = parseInt(m[1], 10);
    const tot = parseInt(m[2], 10);
    if (p >= 1 && tot >= 2 && p <= tot) {
      if (!expectedTotal || Math.abs(tot - expectedTotal) <= 3) {
        return { pageNumber: p, totalPages: tot, confidence: 'high' };
      }
    }
  }
  for (const m of fractionMatches) {
    const p = parseInt(m[1], 10);
    const tot = parseInt(m[2], 10);
    if (p >= 1 && tot >= 5 && p <= tot && tot <= 5000) {
      return { pageNumber: p, totalPages: tot, confidence: 'medium' };
    }
  }

  // 2. Explicit page keyword: "Page 14", "Pg 14", "p. 14"
  const pageMatches = [...cleaned.matchAll(/\b(?:page|pg|p\.?)\s*(\d{1,4})\b/gi)];
  for (const m of pageMatches) {
    const p = parseInt(m[1], 10);
    if (p >= 1 && (!expectedTotal || p <= expectedTotal)) {
      return { pageNumber: p, totalPages: expectedTotal || null, confidence: 'medium' };
    }
  }

  return { pageNumber: null, totalPages: null };
}

async function getWarmOcrWorker() {
  if (!tesseractJs || !tesseractJs.createWorker) return null;
  if (warmOcrWorker) return warmOcrWorker;
  if (!warmOcrWorkerInitPromise) {
    warmOcrWorkerInitPromise = (async () => {
      try {
        console.log('[OCR] Initializing warm singleton Tesseract worker...');
        const worker = await tesseractJs.createWorker('eng');
        await worker.setParameters({
          tessedit_char_whitelist: '0123456789:.-/ ',
          tessedit_pageseg_mode: '6',
        });
        warmOcrWorker = worker;
        console.log('[OCR] Warm singleton Tesseract worker ready (~60ms latency)');
        return worker;
      } catch (err) {
        console.error('[OCR] Failed to initialize Tesseract worker:', err.message);
        warmOcrWorkerInitPromise = null;
        return null;
      }
    })();
  }
  return warmOcrWorkerInitPromise;
}

// Background pre-warm
getWarmOcrWorker().catch(() => {});

// Server-side OCR helper functions
function serverNormalizeAndExtractTimestamps(text) {
  if (!text) return [];
  let cleaned = text
    .replace(/\//g, ' / ')
    .replace(/[oO]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/[S]/g, '5')
    .replace(/(\d{1,2})\s*[:;.,'"-]\s*(\d{2})\s*[:;.,'"-]\s*(\d{2})/g, '$1:$2:$3')
    .replace(/(\d{1,2})\s*[:;.,'"]\s*(\d{2})/g, '$1:$2')
    .replace(/(\d{1,2})\s+(\d{2})\s+(\d{2})/g, '$1:$2:$3')
    .replace(/(\d{1,2})\s+(\d{2})/g, '$1:$2');

  const matches = [...cleaned.matchAll(/(-)?\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g)];
  const valid = [];
  for (const m of matches) {
    if (m[1]) continue;
    const parts = m[2].split(':').map(Number);
    if (parts.length === 3 && parts[1] < 60 && parts[2] < 60) valid.push(m[2]);
    else if (parts.length === 2 && parts[1] < 60) valid.push(m[2]);
  }
  return valid;
}

function serverIsSpreadsheetData(rawText) {
  if (!rawText) return false;
  const timestamps = serverNormalizeAndExtractTimestamps(rawText);
  if (timestamps.length >= 3) return true;
  const lines = rawText.split('\n').filter((l) => l.trim().length > 0);
  let multiColRows = 0;
  for (const line of lines) {
    const tokens = line.trim().split(/\s+/);
    if (tokens.length >= 3) multiColRows++;
  }
  if (lines.length >= 3 && multiColRows >= 2) return true;
  return false;
}

function serverSelectBestCurrentTimestamp(timestamps) {
  if (!timestamps || timestamps.length === 0) return null;
  if (timestamps.length >= 3) return null;
  if (timestamps.length === 1) return timestamps[0];
  const sorted = [...timestamps].sort((a, b) => {
    const parse = (s) => s.split(':').reduce((acc, v) => acc * 60 + Number(v), 0);
    return parse(a) - parse(b);
  });
  return sorted[0];
}

const PORT = process.env.PORT || 3000;
const BASE_DIR = __dirname;
const DATA_DIR = path.join(BASE_DIR, 'data');
const USERS_DIR = path.join(DATA_DIR, 'users');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

// Ensure data directories exist
fs.mkdirSync(USERS_DIR, { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'text/javascript; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

// In-memory active session tokens: token -> { username, displayName, expiresAt }
// Backed by disk in data/sessions.json so server restarts never log users out!
const activeSessions = new Map();

function normalizeUsername(username) {
  const clean = (username || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
  if (clean === 'zerksees' || clean === 'xerxes' || clean === 'zerxes') {
    return 'zerksess';
  }
  return clean;
}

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
      if (sess && sess.expiresAt > now) {
        obj[token] = sess;
      }
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error saving sessions.json:', e.message);
  }
}

// Immediately load persisted sessions on start
loadSessions();

// ================= AUTH UTILITIES =================

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('hex');
}

function loadAccounts() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const accs = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf-8'));
      if (accs.zerksess && !accs.zerksees) {
        accs.zerksees = { ...accs.zerksess };
      }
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

function getUserDataFilePath(username) {
  const norm = normalizeUsername(username);
  return path.join(USERS_DIR, `${norm}.json`);
}

function loadUserProgress(username) {
  const filePath = getUserDataFilePath(username);
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (e) {
    console.error(`Error loading progress for ${username}:`, e.message);
  }
  return null;
}

function saveUserProgress(username, data) {
  const filePath = getUserDataFilePath(username);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (e) {
    console.error(`Error saving progress for ${username}:`, e.message);
    return false;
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
    if (sess.expiresAt > Date.now()) {
      return sess;
    } else {
      activeSessions.delete(token);
      saveSessions();
    }
  }
  return null;
}

// Clean Default Courses Template for New Accounts (Zero Progress)
function getNewAccountDefaultState(displayName) {
  return {
    courses: [
      {
        id: 'course_' + Date.now(),
        title: `${displayName}'s 10+ Hour Course`,
        platform: 'VLC / YouTube',
        totalDurationSeconds: 36000, // 10h 00m 00s
        currentProgressSeconds: 0,   // 0% watched
        lastUpdated: new Date().toISOString(),
        tasks: [
          { id: 't1', title: '00:00:00 - Introduction & Setup', timestampSeconds: 0, completed: false, completedAt: null },
          { id: 't2', title: '01:30:00 - Fundamentals & Syntax', timestampSeconds: 5400, completed: false, completedAt: null },
          { id: 't3', title: '03:15:00 - Core Architecture & Concepts', timestampSeconds: 11700, completed: false, completedAt: null },
          { id: 't4', title: '05:00:00 - Practical Building & Deep Dive', timestampSeconds: 18000, completed: false, completedAt: null },
          { id: 't5', title: '07:30:00 - Advanced Modules & Optimization', timestampSeconds: 27000, completed: false, completedAt: null },
          { id: 't6', title: '09:00:00 - Final Project & Deployment', timestampSeconds: 32400, completed: false, completedAt: null },
        ],
      },
    ],
    dailyLogs: {},
    settings: {
      dailyGoalHours: 2.5,
      geminiApiKey: '',
      geminiModel: 'gemini-1.5-flash',
      soundEffects: true,
    },
    studyCompanion: {
      sessions: [],
      topics: {},
      activeRecall: {
        currentQuiz: null,
        history: [],
      },
      gamification: {
        xp: 0,
        level: 1,
        streakDays: 0,
        lastActiveDate: null,
        dailyXpEarned: 0,
        dailyXpDate: null,
        dailyXpCap: 500,
        badges: [],
        challenges: [
          { id: 'ch_first_session', title: 'Complete your first study session', xp: 50, completed: false },
          { id: 'ch_focus_30', title: 'Achieve 30 minutes of focused study in one day', xp: 75, completed: false },
          { id: 'ch_recall_verified', title: 'Verify understanding of a topic with Active Recall', xp: 100, completed: false },
          { id: 'ch_zero_distraction', title: 'Complete a 25+ min session with >85% efficiency', xp: 120, completed: false },
        ],
      },
      rewards: [
        { id: 'r1', name: '30 Minutes of Gaming', description: 'Enjoy guilt-free gaming after studying', costXp: 150, category: 'Leisure', redeemedCount: 0 },
        { id: 'r2', name: 'Watch an Episode / Movie', description: 'Watch an episode of your favorite show', costXp: 200, category: 'Entertainment', redeemedCount: 0 },
        { id: 'r3', name: 'Special Snack / Coffee', description: 'Treat yourself to your favorite drink or treat', costXp: 100, category: 'Treat', redeemedCount: 0 },
        { id: 'r4', name: 'Afternoon Off / Walk', description: 'Take a relaxed walk outside or take a break', costXp: 80, category: 'Health', redeemedCount: 0 },
      ],
      redemptions: [],
      coachInsights: [],
    },
    activeCourseId: null,
    updatedAt: new Date().toISOString(),
  };
}

function getLocalDateString(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Intelligent Non-Destructive State Merging
function mergeStateSafely(existing, incoming) {
  if (!existing) return incoming || {};
  if (!incoming) return existing;
  const merged = { ...existing, ...incoming };
  const todayStr = incoming.clientToday || getLocalDateString();
  delete merged.clientToday;

  // 1. Intelligent Daily Logs Merge: Protect historical logs from deletion or truncation
  if (existing.dailyLogs) {
    if (!merged.dailyLogs) merged.dailyLogs = {};
    for (const [day, exLog] of Object.entries(existing.dailyLogs)) {
      if (!merged.dailyLogs[day]) {
        merged.dailyLogs[day] = exLog;
      } else {
        const incomingSessions = (merged.dailyLogs[day] && merged.dailyLogs[day].sessions) || [];
        const existingSessions = (exLog && exLog.sessions) || [];
        const sessMap = new Map();
        const isHistorical = day < todayStr;
        if (isHistorical) {
          incomingSessions.forEach((s) => s && s.id && sessMap.set(s.id, s));
          existingSessions.forEach((s) => s && s.id && sessMap.set(s.id, s));
        } else {
          existingSessions.forEach((s) => s && s.id && sessMap.set(s.id, s));
          incomingSessions.forEach((s) => s && s.id && sessMap.set(s.id, s));
        }
        const mergedSessions = Array.from(sessMap.values());
        merged.dailyLogs[day].sessions = mergedSessions;
        merged.dailyLogs[day].totalSeconds = mergedSessions.reduce((acc, s) => acc + (s.deltaSeconds || 0), 0);
      }
    }
  }

  // 2. Intelligent Course Deep Merge: Supports Video, PDF/Book, and General Study types
  if (Array.isArray(existing.courses) && existing.courses.length > 0) {
    if (!Array.isArray(merged.courses) || merged.courses.length === 0) {
      merged.courses = existing.courses;
    } else {
      const exMap = new Map(existing.courses.map((c) => [c.id, c]));
      merged.courses = merged.courses.map((inCourse, idx) => {
        const exCourse = (inCourse.id && exMap.get(inCourse.id)) || (!inCourse.id && idx === 0 ? existing.courses[0] : null);
        if (!exCourse) return inCourse;

        const courseType = inCourse.type || exCourse.type || 'video';
        const isExplicitEdit = inCourse._manualEditAt && (!exCourse._manualEditAt || inCourse._manualEditAt > exCourse._manualEditAt);

        const resCourse = { ...exCourse, ...inCourse, type: courseType };
        if (!resCourse.title || resCourse.title === 'undefined') resCourse.title = exCourse.title;
        if (!resCourse.platform) resCourse.platform = exCourse.platform;

        if (courseType === 'video') {
          if (!resCourse.totalDurationSeconds || resCourse.totalDurationSeconds <= 1) {
            resCourse.totalDurationSeconds = exCourse.totalDurationSeconds;
          }
          resCourse.currentProgressSeconds = isExplicitEdit
            ? (inCourse.currentProgressSeconds ?? exCourse.currentProgressSeconds ?? 0)
            : Math.max(exCourse.currentProgressSeconds || 0, inCourse.currentProgressSeconds || 0);
        } else if (courseType === 'pdf') {
          if (!resCourse.totalPages || resCourse.totalPages < 1) {
            resCourse.totalPages = exCourse.totalPages || 1;
          }
          resCourse.currentPage = isExplicitEdit
            ? (inCourse.currentPage ?? exCourse.currentPage ?? 0)
            : Math.max(exCourse.currentPage || 0, inCourse.currentPage || 0);
          resCourse.currentProgressSeconds = Math.max(exCourse.currentProgressSeconds || 0, inCourse.currentProgressSeconds || 0);
        } else {
          // general study
          resCourse.currentProgressSeconds = isExplicitEdit
            ? (inCourse.currentProgressSeconds ?? exCourse.currentProgressSeconds ?? 0)
            : Math.max(exCourse.currentProgressSeconds || 0, inCourse.currentProgressSeconds || 0);
        }

        const allowTaskChanges = !!inCourse._allowTaskEdit;
        delete resCourse._allowTaskEdit;

        if (!inCourse.tasks || !Array.isArray(inCourse.tasks)) {
          resCourse.tasks = exCourse.tasks || [];
        } else if (inCourse.tasks.length === 0 && !allowTaskChanges && Array.isArray(exCourse.tasks) && exCourse.tasks.length > 0) {
          resCourse.tasks = exCourse.tasks;
        } else if (Array.isArray(exCourse.tasks) && exCourse.tasks.length > 0) {
          const exTasksMap = new Map(exCourse.tasks.map((t) => [t.id, t]));
          resCourse.tasks = inCourse.tasks.map((t) => {
            const exT = exTasksMap.get(t.id);
            if (!exT) return t;
            const completed = allowTaskChanges ? !!t.completed : (!!t.completed || !!exT.completed);
            return {
              ...exT,
              ...t,
              title: t.title || exT.title,
              timestampSeconds: t.timestampSeconds !== undefined ? t.timestampSeconds : exT.timestampSeconds,
              pageNumber: t.pageNumber !== undefined ? t.pageNumber : exT.pageNumber,
              completed,
              completedAt: completed ? (t.completedAt || exT.completedAt) : null,
            };
          });
        }
        return resCourse;
      });
    }
  }

  if (!merged.activeCourseId && existing.activeCourseId) {
    merged.activeCourseId = existing.activeCourseId;
  }
  if (!merged.settings && existing.settings) {
    merged.settings = existing.settings;
  }
  if (!merged.studyCompanion && existing.studyCompanion) {
    merged.studyCompanion = existing.studyCompanion;
  }

  merged.updatedAt = new Date().toISOString();
  return merged;
}

// ================= YOUTUBE FETCHER UTILITIES =================

function formatSeconds(totalSec) {
  if (!totalSec || isNaN(totalSec)) return '00:00:00';
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function parseTimestamp(str) {
  if (!str) return 0;
  const cleaned = String(str).trim();
  const parts = cleaned.split(':').map((p) => parseInt(p, 10));
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function parseChaptersFromDescription(desc) {
  if (!desc) return [];
  const lines = desc.split('\n');
  const chapters = [];
  const regex = /(?:\[|\(|\b)(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\)|\b)\s*[-:—]?\s*(.+)/;

  for (let rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const cleaned = line.replace(/^[^\w\d\[\(]+/, '').trim();
    const match = cleaned.match(regex);
    if (match) {
      const timeStr = match[1];
      const title = match[2].trim().replace(/^[-:—\s]+/, '');
      const sec = parseTimestamp(timeStr);
      chapters.push({
        id: 't_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        timeStr,
        title: title || `Chapter ${chapters.length + 1}`,
        timestampSeconds: sec,
        completed: false,
        completedAt: null,
      });
    }
  }
  chapters.sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  return chapters;
}

function fetchYouTubeDetails(videoUrl) {
  return new Promise((resolve, reject) => {
    let videoId = null;
    try {
      const u = new URL(videoUrl);
      if (u.hostname.includes('youtu.be')) {
        videoId = u.pathname.slice(1).split(/[?#]/)[0];
      } else if (u.searchParams.get('v')) {
        videoId = u.searchParams.get('v');
      } else if (u.pathname.includes('/embed/')) {
        videoId = u.pathname.split('/embed/')[1].split(/[?#]/)[0];
      }
    } catch (e) {
      if (/^[a-zA-Z0-9_-]{11}$/.test(videoUrl.trim())) {
        videoId = videoUrl.trim();
      }
    }

    if (!videoId) {
      return reject(new Error('Invalid YouTube URL or Video ID. Example: https://www.youtube.com/watch?v=...'));
    }

    const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const req = https.get(
      targetUrl,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          const m = data.match(/ytInitialPlayerResponse\s*=\s*({.+?});(?:var|\s*<\/script>)/s);
          if (!m) {
            return reject(new Error('Could not parse YouTube video metadata. Video may be private or unavailable.'));
          }

          try {
            const playerResponse = JSON.parse(m[1]);
            const details = playerResponse.videoDetails || {};
            const title = details.title || 'YouTube Course';
            const durationSec = parseInt(details.lengthSeconds, 10) || 0;
            const description = details.shortDescription || '';
            const chapters = parseChaptersFromDescription(description);

            resolve({
              videoId,
              title,
              durationSeconds: durationSec,
              durationFormatted: formatSeconds(durationSec),
              chaptersCount: chapters.length,
              chapters,
              descriptionPreview: description.slice(0, 400),
            });
          } catch (err) {
            reject(new Error('Failed to parse YouTube player response: ' + err.message));
          }
        });
      }
    );

    req.on('error', (err) => reject(new Error('Network error fetching YouTube: ' + err.message)));
    req.setTimeout(12000, () => {
      req.destroy();
      reject(new Error('YouTube request timed out'));
    });
  });
}

// ================= AI REQUEST QUEUE & CONCURRENCY LOCK =================
let isAiRequestRunning = false;
const aiRequestQueue = [];

function processNextAiRequest() {
  if (isAiRequestRunning || aiRequestQueue.length === 0) return;
  const nextTask = aiRequestQueue.shift();
  isAiRequestRunning = true;
  nextTask()
    .catch((err) => {
      console.error('AI Request error in queue:', err.message);
    })
    .finally(() => {
      isAiRequestRunning = false;
      processNextAiRequest();
    });
}

function queueAiRequest(taskFn) {
  return new Promise((resolve, reject) => {
    // If an inference is running and queue already has a pending item,
    // drop the stale frame in queue to prioritize the newest user frame.
    if (aiRequestQueue.length >= 1) {
      const dropped = aiRequestQueue.shift();
      if (dropped && typeof dropped.reject === 'function') {
        dropped.reject(new Error('AI inference queue busy. Dropped older frame for latest.'));
      }
    }
    const wrappedTask = () => {
      return taskFn().then(resolve).catch(reject);
    };
    wrappedTask.reject = reject;
    aiRequestQueue.push(wrappedTask);
    processNextAiRequest();
  });
}

// ================= REQUEST HANDLER (HTTP & HTTPS) =================

const handleRequest = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Permissions-Policy', 'display-capture=*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // Helper to read JSON request body
  const readJsonBody = () => {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          resolve(body ? JSON.parse(body) : {});
        } catch (e) {
          reject(new Error('Invalid JSON'));
        }
      });
      req.on('error', reject);
    });
  };

  // ================= AUTH ROUTES =================

  // POST /api/auth/register
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    try {
      const { username, password, displayName } = await readJsonBody();
      const cleanUser = (username || '').toLowerCase().trim();
      const cleanPass = (password || '').trim();
      const cleanName = (displayName || username || '').trim();

      if (!cleanUser || cleanUser.length < 3) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Username must be at least 3 characters' }));
        return;
      }

      if (!cleanPass || cleanPass.length < 4) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Password must be at least 4 characters' }));
        return;
      }

      const accounts = loadAccounts();
      if (accounts[cleanUser]) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Username is already taken' }));
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPassword(cleanPass, salt);

      accounts[cleanUser] = {
        username: cleanUser,
        displayName: cleanName,
        salt,
        hash,
        createdAt: new Date().toISOString(),
      };
      saveAccounts(accounts);

      // Create new clean initial state for this user starting at 0 progress
      const initState = getNewAccountDefaultState(cleanName);
      initState.activeCourseId = initState.courses[0].id;
      saveUserProgress(cleanUser, initState);

      // Create session
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + 30 * 86400000; // 30 days
      activeSessions.set(token, { username: cleanUser, displayName: cleanName, expiresAt });
      saveSessions();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        token,
        user: { username: cleanUser, displayName: cleanName },
        state: initState,
      }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: e.message }));
    }
    return;
  }

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const { username, password } = await readJsonBody();
      const rawUser = (username || '').toLowerCase().trim();
      const cleanPass = (password || '').trim();
      const normUser = normalizeUsername(rawUser);

      const accounts = loadAccounts();
      const account = accounts[rawUser] || accounts[normUser];

      if (!account) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Invalid username or password' }));
        return;
      }

      const expectedHash = hashPassword(cleanPass, account.salt);
      if (expectedHash !== account.hash) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Invalid username or password' }));
        return;
      }

      const canonicalUser = account.username || normUser;
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + 30 * 86400000;
      activeSessions.set(token, { username: canonicalUser, displayName: account.displayName, expiresAt });
      saveSessions();

      const userState = loadUserProgress(canonicalUser) || getNewAccountDefaultState(account.displayName);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        token,
        user: { username: canonicalUser, displayName: account.displayName },
        state: userState,
      }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: e.message }));
    }
    return;
  }

  // GET /api/auth/me
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const session = getSessionUser(req);
    if (!session) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ authenticated: false }));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      authenticated: true,
      user: { username: session.username, displayName: session.displayName },
    }));
    return;
  }

  // POST /api/auth/logout
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      activeSessions.delete(token);
      saveSessions();
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  // ================= PER-USER STATE API =================

  // GET /api/user/state
  if (pathname === '/api/user/state' && req.method === 'GET') {
    const session = getSessionUser(req);
    if (!session) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized. Please log in.' }));
      return;
    }

    const userState = loadUserProgress(session.username) || getNewAccountDefaultState(session.displayName);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, state: userState }));
    return;
  }

  // POST /api/user/state
  if (pathname === '/api/user/state' && req.method === 'POST') {
    const session = getSessionUser(req);
    if (!session) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized. Please log in.' }));
      return;
    }

    try {
      const incoming = await readJsonBody();
      const existing = loadUserProgress(session.username);
      const mergedState = mergeStateSafely(existing, incoming);

      saveUserProgress(session.username, mergedState);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, savedAt: mergedState.updatedAt }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: e.message }));
    }
    return;
  }

  // Compatibility route for single-machine fallback: /api/state
  const DATA_FILE = path.join(DATA_DIR, 'progress.json');
  if (pathname === '/api/state') {
    if (req.method === 'GET') {
      fs.readFile(DATA_FILE, 'utf-8', (err, data) => {
        if (err || !data) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ exists: false }));
        } else {
          try {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ exists: true, data: JSON.parse(data) }));
          } catch (e) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ exists: false }));
          }
        }
      });
      return;
    } else if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          const incoming = JSON.parse(body);
          let existing = null;
          try {
            if (fs.existsSync(DATA_FILE)) {
              existing = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
            }
          } catch (e) {}
          const mergedState = mergeStateSafely(existing, incoming);
          fs.writeFileSync(DATA_FILE, JSON.stringify(mergedState, null, 2));
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, savedAt: mergedState.updatedAt }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'Invalid JSON body' }));
        }
      });
      return;
    }
  }

  // API Endpoint: /api/fetch-youtube?url=...
  if (pathname === '/api/fetch-youtube') {
    const videoUrl = parsedUrl.searchParams.get('url');
    if (!videoUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing "url" query parameter' }));
      return;
    }

    try {
      const result = await fetchYouTubeDetails(videoUrl);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, ...result }));
    } catch (err) {
      res.writeHead(422, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // ================= LOCAL OLLAMA AI PROXY (/api/ai/*) =================
  if (pathname === '/api/ai/status' && req.method === 'GET') {
    const statusReq = http.request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: '/api/tags',
        method: 'GET',
        timeout: 4000,
      },
      (ollamaRes) => {
        let raw = '';
        ollamaRes.on('data', (c) => (raw += c));
        ollamaRes.on('end', () => {
          try {
            const data = JSON.parse(raw);
            const models = (data.models || []).map((m) => m.name || m.model);
            const hasQwen = models.some((m) => m.includes('qwen3.5:0.8b') || m.includes('qwen-vision'));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: true,
                available: true,
                targetModelFound: hasQwen,
                recommendedModel: 'qwen3.5:0.8b',
                models,
                activeRequests: isAiRequestRunning ? 1 : 0,
              })
            );
          } catch (e) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, available: true, error: 'Failed to parse Ollama tags' }));
          }
        });
      }
    );

    statusReq.on('error', (err) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: false,
          available: false,
          error: `Ollama is not responding at 127.0.0.1:11434 (${err.message})`,
          help: 'Run `ollama serve` and ensure `qwen3.5:0.8b` is installed via `ollama pull qwen3.5:0.8b`',
        })
      );
    });

    statusReq.on('timeout', () => {
      statusReq.destroy();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, available: false, error: 'Ollama status request timed out' }));
    });

    statusReq.end();
    return;
  }

  if (pathname === '/api/ai/chat' && req.method === 'POST') {
    try {
      const payload = await readJsonBody();
      
      // Execute through strict single-request concurrency lock
      const aiResult = await queueAiRequest(() => {
        return new Promise((resolve, reject) => {
          const postData = JSON.stringify(payload);
          const aiReq = http.request(
            {
              hostname: '127.0.0.1',
              port: 11434,
              path: '/api/chat',
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData),
              },
              timeout: 120000, // 120s timeout for CPU inference on Core i5
            },
            (aiRes) => {
              let responseBody = '';
              aiRes.on('data', (chunk) => (responseBody += chunk));
              aiRes.on('end', () => {
                if (aiRes.statusCode >= 200 && aiRes.statusCode < 300) {
                  try {
                    const parsed = JSON.parse(responseBody);
                    resolve({ statusCode: 200, body: parsed });
                  } catch (e) {
                    resolve({ statusCode: 200, body: responseBody });
                  }
                } else {
                  reject(new Error(`Ollama returned HTTP ${aiRes.statusCode}: ${responseBody}`));
                }
              });
            }
          );

          aiReq.on('error', (err) => {
            reject(new Error(`Ollama connection error: ${err.message}`));
          });

          aiReq.on('timeout', () => {
            aiReq.destroy();
            reject(new Error('Ollama inference timed out after 120 seconds'));
          });

          aiReq.write(postData);
          aiReq.end();
        });
      });

      res.writeHead(aiResult.statusCode, { 'Content-Type': 'application/json' });
      res.end(typeof aiResult.body === 'string' ? aiResult.body : JSON.stringify(aiResult.body));
    } catch (err) {
      const statusCode = err.message.includes('busy') || err.message.includes('queue') ? 429 : 500;
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // ================= HIGH-PRECISION OCR ENDPOINT (/api/ai/ocr) =================
  if (pathname === '/api/ai/ocr' && req.method === 'POST') {
    try {
      const payload = await readJsonBody();
      let imgBuffer = null;
      if (payload.image) {
        if (payload.image.startsWith('data:image/')) {
          const base64Data = payload.image.replace(/^data:image\/\w+;base64,/, '');
          imgBuffer = Buffer.from(base64Data, 'base64');
        } else {
          imgBuffer = Buffer.from(payload.image, 'base64');
        }
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Missing image in request body' }));
        return;
      }

      const worker = await getWarmOcrWorker();
      if (!worker) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'OCR worker unavailable on server' }));
        return;
      }

      const t0 = Date.now();
      const isPdfMode = payload.mode === 'pdf';
      const expectedTotal = parseInt(payload.expectedTotalPages || '0', 10) || 0;
      const whitelist = isPdfMode
        ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789:/.-[]() '
        : '0123456789:.-/ ';

      if (isPdfMode) {
        await worker.setParameters({ tessedit_char_whitelist: whitelist, tessedit_pageseg_mode: '6' });
        let result = await worker.recognize(imgBuffer);
        let rawText = result.data?.text || '';
        let pageInfo = serverExtractPdfPageInfo(rawText, expectedTotal);

        if (!pageInfo.pageNumber) {
          await worker.setParameters({ tessedit_pageseg_mode: '11' });
          result = await worker.recognize(imgBuffer);
          rawText = result.data?.text || '';
          pageInfo = serverExtractPdfPageInfo(rawText, expectedTotal);
        }

        // Restore numeric whitelist for subsequent video scans
        await worker.setParameters({ tessedit_char_whitelist: '0123456789:.-/ ', tessedit_pageseg_mode: '6' });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            mode: 'pdf',
            text: rawText.trim(),
            pageNumber: pageInfo.pageNumber,
            totalPages: pageInfo.totalPages,
            confidence: pageInfo.confidence || null,
            latencyMs: Date.now() - t0,
          })
        );
        return;
      }

      // Video Timestamp OCR mode
      await worker.setParameters({ tessedit_char_whitelist: whitelist, tessedit_pageseg_mode: '6' });
      let result = await worker.recognize(imgBuffer);
      let rawText = result.data?.text || '';
      let timestamps = serverNormalizeAndExtractTimestamps(rawText);
      let isSpreadsheet = serverIsSpreadsheetData(rawText);
      let best = isSpreadsheet ? null : serverSelectBestCurrentTimestamp(timestamps);

      // Pass 2: If no valid timestamp and not a spreadsheet, try PSM 11 (sparse text)
      if (!best && !isSpreadsheet) {
        await worker.setParameters({ tessedit_pageseg_mode: '11' });
        result = await worker.recognize(imgBuffer);
        rawText = result.data?.text || '';
        timestamps = serverNormalizeAndExtractTimestamps(rawText);
        isSpreadsheet = serverIsSpreadsheetData(rawText);
        best = isSpreadsheet ? null : serverSelectBestCurrentTimestamp(timestamps);
      }

      // Pass 3: If still no timestamp, try PSM 7 (single line)
      if (!best && !isSpreadsheet) {
        await worker.setParameters({ tessedit_pageseg_mode: '7' });
        result = await worker.recognize(imgBuffer);
        rawText = result.data?.text || '';
        timestamps = serverNormalizeAndExtractTimestamps(rawText);
        isSpreadsheet = serverIsSpreadsheetData(rawText);
        best = isSpreadsheet ? null : serverSelectBestCurrentTimestamp(timestamps);
      }

      let totalDuration = null;
      if (timestamps.length >= 2) {
        const sorted = [...timestamps].sort((a, b) => {
          const parse = (s) => s.split(':').reduce((acc, v) => acc * 60 + Number(v), 0);
          return parse(a) - parse(b);
        });
        totalDuration = sorted[sorted.length - 1];
      }

      const latencyMs = Date.now() - t0;

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          text: rawText.trim(),
          timestamps,
          currentTimestamp: best,
          totalDuration,
          isSpreadsheet,
          latencyMs,
        })
      );
    } catch (err) {
      console.error('[OCR] Server OCR error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // ================= MEMEFOCUS BUILT-IN CLIPS API (/api/memes) =================
  if (pathname === '/api/memes' && req.method === 'GET') {
    const clipDirs = [
      { dir: path.join(BASE_DIR, 'memefocus', 'sample-brainrot-clips'), prefix: '/memefocus/sample-brainrot-clips/' },
      { dir: path.join(BASE_DIR, 'assets', 'memes'), prefix: '/assets/memes/' },
    ];
    const allowedExt = new Set(['.mp4', '.webm', '.mov', '.gif', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav']);
    const clips = [];
    for (const entry of clipDirs) {
      try {
        if (fs.existsSync(entry.dir)) {
          for (const fileName of fs.readdirSync(entry.dir)) {
            const ext = path.extname(fileName).toLowerCase();
            if (allowedExt.has(ext)) {
              const kind = ['.mp4', '.webm', '.mov'].includes(ext) ? 'video' : ['.mp3', '.wav'].includes(ext) ? 'audio' : 'image';
              clips.push({
                id: 'builtin_' + fileName.replace(/[^a-z0-9]/gi, '_'),
                name: fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
                fileName,
                url: entry.prefix + encodeURIComponent(fileName),
                kind,
              });
            }
          }
        }
      } catch (e) {}
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, clips }));
    return;
  }

  // ================= STATIC FILE SERVING =================
  let reqPath = decodeURI(pathname);
  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  const filePath = path.join(BASE_DIR, reqPath);

  if (!filePath.startsWith(BASE_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      const fallback = path.join(BASE_DIR, 'index.html');
      fs.readFile(fallback, (fErr, content) => {
        if (fErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('404 Not Found');
        } else {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
          res.end(content);
        }
      });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // Support HTTP Range requests for video/audio streaming & looping
    const range = req.headers.range;
    if (range && (contentType.startsWith('video/') || contentType.startsWith('audio/'))) {
      const total = stats.size;
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      if (!isNaN(start) && start < total) {
        const clampedEnd = Math.min(end, total - 1);
        const chunkSize = clampedEnd - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${clampedEnd}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
        });
        fs.createReadStream(filePath, { start, end: clampedEnd }).pipe(res);
        return;
      }
    }

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Server Error');
      } else {
        res.writeHead(200, {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        });
        res.end(content);
      }
    });
  });
};

// ================= HTTP SERVER =================
const server = http.createServer(handleRequest);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n==================================================`);
  console.log(`🚀 StreamPulse Server & Multi-User Auth Engine Running!`);
  console.log(`📡 Local:   http://localhost:${PORT}`);
  console.log(`🌐 Network: http://0.0.0.0:${PORT}`);
  console.log(`==================================================`);
});

// ================= HTTPS SERVER (FOR SECURE SCREEN CAPTURE) =================
const CERT_FILE = path.join(DATA_DIR, 'cert.pem');
const KEY_FILE = path.join(DATA_DIR, 'key.pem');
const HTTPS_PORT = process.env.HTTPS_PORT || 3443;
let httpsServer = null;

if (fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE)) {
  try {
    httpsServer = https.createServer({
      key: fs.readFileSync(KEY_FILE),
      cert: fs.readFileSync(CERT_FILE),
    }, handleRequest);

    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`🔒 Secure HTTPS Server Running for Screen Capture!`);
      console.log(`📡 HTTPS Local:   https://localhost:${HTTPS_PORT}`);
      console.log(`🌐 HTTPS Network: https://192.168.1.12:${HTTPS_PORT}`);
      console.log(`==================================================\n`);
    });
  } catch (e) {
    console.warn('Could not start HTTPS server:', e.message);
  }
} else {
  console.log(`ℹ️ No SSL certificates found in ${DATA_DIR}. HTTPS server skipped.\n`);
}
