/**
 * DeepStudy Per-User Storage & Non-Destructive State Merge Engine
 */

const fs = require('fs');
const path = require('path');
const { USERS_DIR, LEGACY_PROGRESS_FILE, readJsonBody, sendJson } = require('./config');

function normalizeUsername(username) {
  const clean = (username || '').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
  if (clean === 'zerksees' || clean === 'xerxes' || clean === 'zerxes') {
    return 'zerksess';
  }
  return clean;
}

function getUserDataFilePath(username) {
  return path.join(USERS_DIR, `${normalizeUsername(username)}.json`);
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

function getNewAccountDefaultState(displayName) {
  return {
    courses: [
      {
        id: 'course_' + Date.now(),
        type: 'video',
        title: `${displayName}'s 10+ Hour Course`,
        platform: 'VLC / YouTube',
        totalDurationSeconds: 36000,
        currentProgressSeconds: 0,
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
      activeRecall: { currentQuiz: null, history: [] },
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

function mergeCourseTasks(exTasks, inTasks, allowTaskChanges) {
  if (!Array.isArray(inTasks)) return exTasks || [];
  if (inTasks.length === 0 && !allowTaskChanges && Array.isArray(exTasks) && exTasks.length > 0) return exTasks;
  if (!Array.isArray(exTasks) || exTasks.length === 0) return inTasks;

  const exTasksMap = new Map(exTasks.map((t) => [t.id, t]));
  return inTasks.map((t) => {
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

function mergeStateSafely(existing, incoming) {
  if (!existing) return incoming || {};
  if (!incoming) return existing;
  const merged = { ...existing, ...incoming };
  const todayStr = incoming.clientToday || getLocalDateString();
  delete merged.clientToday;

  if (existing.dailyLogs) {
    if (!merged.dailyLogs) merged.dailyLogs = {};
    for (const [day, exLog] of Object.entries(existing.dailyLogs)) {
      if (!merged.dailyLogs[day]) {
        merged.dailyLogs[day] = exLog;
      } else {
        const incomingSessions = (merged.dailyLogs[day] && merged.dailyLogs[day].sessions) || [];
        const existingSessions = (exLog && exLog.sessions) || [];
        const sessMap = new Map();
        if (day < todayStr) {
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
          resCourse.currentProgressSeconds = isExplicitEdit
            ? (inCourse.currentProgressSeconds ?? exCourse.currentProgressSeconds ?? 0)
            : Math.max(exCourse.currentProgressSeconds || 0, inCourse.currentProgressSeconds || 0);
        }

        const allowTaskChanges = !!inCourse._allowTaskEdit;
        delete resCourse._allowTaskEdit;
        resCourse.tasks = mergeCourseTasks(exCourse.tasks, inCourse.tasks, allowTaskChanges);
        return resCourse;
      });
    }
  }

  if (!merged.activeCourseId && existing.activeCourseId) merged.activeCourseId = existing.activeCourseId;
  if (!merged.settings && existing.settings) merged.settings = existing.settings;
  if (!merged.studyCompanion && existing.studyCompanion) merged.studyCompanion = existing.studyCompanion;

  merged.updatedAt = new Date().toISOString();
  return merged;
}

async function handleStateRoutes(pathname, req, res, getSessionUser) {
  if (pathname === '/api/user/state') {
    const session = getSessionUser(req);
    if (!session) return sendJson(res, 401, { error: 'Unauthorized. Please log in.' });

    if (req.method === 'GET') {
      const userState = loadUserProgress(session.username) || getNewAccountDefaultState(session.displayName);
      return sendJson(res, 200, { success: true, state: userState });
    }
    if (req.method === 'POST') {
      try {
        const incoming = await readJsonBody(req);
        const existing = loadUserProgress(session.username);
        const mergedState = mergeStateSafely(existing, incoming);
        saveUserProgress(session.username, mergedState);
        return sendJson(res, 200, { success: true, savedAt: mergedState.updatedAt });
      } catch (e) {
        return sendJson(res, 500, { success: false, error: e.message });
      }
    }
  }

  if (pathname === '/api/state') {
    if (req.method === 'GET') {
      try {
        if (!fs.existsSync(LEGACY_PROGRESS_FILE)) return sendJson(res, 200, { exists: false });
        const data = JSON.parse(fs.readFileSync(LEGACY_PROGRESS_FILE, 'utf-8'));
        return sendJson(res, 200, { exists: true, data });
      } catch (e) {
        return sendJson(res, 200, { exists: false });
      }
    }
    if (req.method === 'POST') {
      try {
        const incoming = await readJsonBody(req);
        let existing = null;
        try {
          if (fs.existsSync(LEGACY_PROGRESS_FILE)) existing = JSON.parse(fs.readFileSync(LEGACY_PROGRESS_FILE, 'utf-8'));
        } catch (e) {}
        const mergedState = mergeStateSafely(existing, incoming);
        fs.writeFileSync(LEGACY_PROGRESS_FILE, JSON.stringify(mergedState, null, 2));
        return sendJson(res, 200, { success: true, savedAt: mergedState.updatedAt });
      } catch (err) {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
    }
  }

  return false;
}

module.exports = {
  normalizeUsername,
  loadUserProgress,
  saveUserProgress,
  getNewAccountDefaultState,
  mergeStateSafely,
  handleStateRoutes,
};
