/**
 * StreamPulse Application State Store & Persistence Engine
 * Supports Video Courses, PDF / Book Reading, and General Study Projects
 */

const STORAGE_KEYS = {
  COURSES: 'streampulse_courses_fresh_v3',
  DAILY_LOGS: 'streampulse_daily_logs_fresh_v3',
  SETTINGS: 'streampulse_settings_fresh_v3',
  ACTIVE_COURSE: 'streampulse_active_course_fresh_v3',
  AUTH_TOKEN: 'streampulse_auth_token_v3',
  AUTH_USER: 'streampulse_auth_user_v3',
  STUDY_COMPANION: 'streampulse_study_companion_v1',
};

const COURSE_TYPES = {
  VIDEO: 'video',
  PDF: 'pdf',
  GENERAL: 'general',
};

const STUDY_MODE_LABELS = {
  reading: { label: 'Reading PDF / Book', icon: 'book-open', color: 'cyan' },
  problem_solving: { label: 'Problem Solving / Practice', icon: 'code-2', color: 'blue' },
  note_taking: { label: 'Note Taking / Summary', icon: 'pen-tool', color: 'indigo' },
  revision: { label: 'Exam Prep / Revision', icon: 'brain', color: 'amber' },
  video: { label: 'Video Lecture', icon: 'youtube', color: 'red' },
  general: { label: 'Focused Study', icon: 'sparkles', color: 'emerald' },
};

const CLEAN_DEFAULT_COURSES = [
  {
    id: 'course_youtube_10h',
    type: 'video',
    title: 'My YouTube Course (10+ Hours)',
    platform: 'YouTube',
    totalDurationSeconds: 36000,
    currentProgressSeconds: 0,
    notes: '',
    lastUpdated: new Date().toISOString(),
    tasks: [
      { id: 't1', title: '00:00:00 - Introduction & Foundations', timestampSeconds: 0, completed: false, completedAt: null },
      { id: 't2', title: '01:30:00 - Fundamentals & Core Concepts', timestampSeconds: 5400, completed: false, completedAt: null },
      { id: 't3', title: '03:15:00 - Practical Exercises & Deep Dive', timestampSeconds: 11700, completed: false, completedAt: null },
      { id: 't4', title: '05:00:00 - Building Project Part 1', timestampSeconds: 18000, completed: false, completedAt: null },
      { id: 't5', title: '07:30:00 - Advanced Techniques & Optimization', timestampSeconds: 27000, completed: false, completedAt: null },
      { id: 't6', title: '09:00:00 - Final Project & Deployment', timestampSeconds: 32400, completed: false, completedAt: null },
    ],
  },
];

const DEFAULT_MEMEFOCUS_SETTINGS = {
  enabled: true,
  chaosMode: false,
  chaosCount: 3,
  gracePeriodSec: 3,
  soundEnabled: true,
  triggerOnAiDistraction: true,
  triggerOnInactive: false,
  triggerOnTabSwitch: false,
  triggerOnWebcamAway: false,
  disabledClipIds: [],
};

const DEFAULT_SETTINGS = {
  dailyGoalHours: 2.5,
  geminiApiKey: '',
  geminiModel: 'gemini-1.5-flash',
  soundEffects: true,
  memeFocus: { ...DEFAULT_MEMEFOCUS_SETTINGS },
};

const DEFAULT_STUDY_COMPANION = {
  currentSession: {
    id: null,
    isActive: false,
    isPaused: false,
    startTime: null,
    endTime: null,
    totalDurationSec: 0,
    focusedSec: 0,
    educationalVideoSec: 0,
    problemSolvingSec: 0,
    noteTakingSec: 0,
    readingSec: 0,
    distractionSec: 0,
    breakSec: 0,
    unknownSec: 0,
    subjects: [],
    topics: [],
    interruptions: 0,
    contextSwitches: 0,
    timeline: [],
  },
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
};

// ================= GLOBAL STATE =================
let state = {
  user: null,
  authToken: null,
  courses: [],
  activeCourseId: null,
  dailyLogs: {},
  settings: { ...DEFAULT_SETTINGS },
  taskFilter: 'all',
  editingCourseId: null,

  activeMainTab: 'roadmap', // 'roadmap' | 'pdf_reader' | 'companion'
  activeCompanionSubTab: 'timeline',
  selectedTopicFilter: 'ALL',

  studyCompanion: JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION)),

  timer: {
    isRunning: false,
    mode: 'pomodoro', // 'stopwatch' | 'pomodoro'
    pomodoroFocusMinutes: 25,
    pomodoroBreakMinutes: 5,
    pomodoroPhase: 'focus', // 'focus' | 'break'
    remainingSeconds: 1500,
    seconds: 0, // total focus seconds elapsed in current run
    studyMode: 'reading',
    intervalId: null,
  },

  pdfReader: {
    fileName: '',
    objectUrl: null,
  },

  scan: {
    file: null,
    dataUrl: '',
    detectedTimestamp: '00:00:00',
    detectedSeconds: 0,
    detectedPage: 0,
    targetCourseId: null,
    deltaSeconds: 0,
    sessionNote: '',
  },

  aiMonitor: {
    stream: null,
    isRunning: false,
    isPaused: false,
    targetCourseId: null,
    intervalSeconds: 12,
    maxResolution: 1024,
    sensitivityThreshold: 0.05,
    heartbeatSeconds: 60,
    optInThumbnails: false,
    clockTimerId: null,
    sampleTimerId: null,
    startTime: null,
    lastAiInferenceTime: 0,
    isAiRequestInFlight: false,
    totalElapsedSec: 0,
    focusedSec: 0,
    idleSec: 0,
    distractionSec: 0,
    unknownSec: 0,
    lastScreenMovementAt: 0,
    pdfPageHistory: [],
    pendingJumpPage: null,
    currentPageDwell: null,
    verifiedPagesSet: null,
    pdfOcrRegion: null,
    sampleCount: 0,
    aiInferenceCount: 0,
    skippedCount: 0,
    staticFrameCount: 0,
    initialTimestampSec: null,
    latestTimestampSec: null,
    consecutiveUnchangedFrames: 0,
    prev32Grid: null,
    lastFramePixelHash: null,
    detectedTopics: new Set(),
    detectedSubjects: new Set(),
    activityBreakdown: {
      FOCUSED_STUDY: 0,
      READING: 0,
      EDUCATIONAL_VIDEO: 0,
      NOTE_TAKING: 0,
      PROBLEM_SOLVING: 0,
      DISTRACTION: 0,
      BREAK: 0,
      INACTIVE: 0,
      UNKNOWN: 0,
    },
    lastResult: null,
    recentObservations: [],
    sessionSnapshots: [],
    finalReport: null,
  },
};

let dailyChartInstance = null;

// ================= COURSE NORMALIZATION & UNIFIED METADATA =================

function normalizeCourse(course) {
  if (!course) return null;
  const type = course.type || COURSE_TYPES.VIDEO;
  return {
    ...course,
    type,
    platform: course.platform || (type === 'pdf' ? 'PDF / Textbook' : type === 'general' ? 'General Study' : 'YouTube'),
    notes: typeof course.notes === 'string' ? course.notes : '',
    tasks: Array.isArray(course.tasks) ? course.tasks : [],
    totalPages: type === 'pdf' ? Math.max(1, parseInt(course.totalPages || 100, 10)) : (course.totalPages || 0),
    currentPage: type === 'pdf' ? Math.max(0, parseInt(course.currentPage || 0, 10)) : (course.currentPage || 0),
    totalDurationSeconds: course.totalDurationSeconds || (type === 'video' ? 36000 : 0),
    currentProgressSeconds: course.currentProgressSeconds || 0,
  };
}

function getActiveCourse() {
  return state.courses.find((c) => c.id === state.activeCourseId) || state.courses[0] || null;
}

/**
 * Returns unified display metadata for Video Courses, PDF / Books, and General Study Projects.
 */
function getCourseMeta(course) {
  const c = normalizeCourse(course);
  if (!c) return null;

  const tasks = c.tasks || [];
  const tasksTotal = tasks.length;
  const tasksCompleted = tasks.filter((t) => t.completed).length;

  if (c.type === COURSE_TYPES.PDF) {
    const liveBonusSec = (state.aiMonitor?.isRunning && (state.aiMonitor?.targetCourseId || state.activeCourseId) === c.id)
      ? (state.aiMonitor.focusedSec || 0)
      : 0;
    const totalReadSec = (c.currentProgressSeconds || 0) + liveBonusSec;
    const total = Math.max(1, c.totalPages || 1);
    const current = Math.min(total, Math.max(0, c.currentPage || 0));
    const remaining = Math.max(0, total - current);
    const percent = Math.min(100, Math.round((current / total) * 100));
    return {
      type: COURSE_TYPES.PDF,
      badgeText: c.platform || 'PDF / Book',
      badgeIcon: 'book-open',
      badgeColor: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20',
      durationBadgeText: `${total} Pages${totalReadSec ? ' • ' + formatDurationHuman(totalReadSec) + ' read' : ''}`,
      progressLabelCurrent: 'Current Page:',
      progressLabelTotal: 'Total Pages:',
      progressLabelRemaining: 'Remaining:',
      currentFormatted: `Page ${current}`,
      totalFormatted: `${total} Pages`,
      remainingFormatted: `${remaining} page${remaining !== 1 ? 's' : ''}`,
      barStartLabel: 'Page 0 (Start)',
      barCurrentLabel: `Page ${current} Read`,
      barTotalLabel: `Page ${total} (Finish)`,
      ctaZeroText: 'Update your page progress, open PDF Reader, or start AI Monitor to auto-detect pages!',
      ctaDoneText: 'Book / PDF Completed! 🏆',
      percent,
      current,
      total,
      remaining,
      tasksCompleted,
      tasksTotal,
    };
  }

  if (c.type === COURSE_TYPES.GENERAL) {
    const liveBonusSec = (state.aiMonitor?.isRunning && (state.aiMonitor?.targetCourseId || state.activeCourseId) === c.id)
      ? (state.aiMonitor.focusedSec || 0)
      : 0;
    const loggedSec = (c.currentProgressSeconds || 0) + liveBonusSec;
    const targetSec = c.totalDurationSeconds || 0;
    let percent = 0;

    if (targetSec > 0) {
      percent = Math.min(100, Math.round((loggedSec / targetSec) * 100));
    } else if (tasksTotal > 0) {
      percent = Math.round((tasksCompleted / tasksTotal) * 100);
    }

    const remainingSec = targetSec > 0 ? Math.max(0, targetSec - loggedSec) : 0;
    return {
      type: COURSE_TYPES.GENERAL,
      badgeText: c.platform || 'General Study',
      badgeIcon: 'graduation-cap',
      badgeColor: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
      durationBadgeText: targetSec > 0
        ? `Target: ${(targetSec / 3600).toFixed(1)}h Study`
        : `${tasksCompleted}/${tasksTotal} Milestones`,
      progressLabelCurrent: 'Time Studied:',
      progressLabelTotal: targetSec > 0 ? 'Target Hours:' : 'Tasks Done:',
      progressLabelRemaining: targetSec > 0 ? 'Remaining:' : 'Remaining Tasks:',
      currentFormatted: formatDurationHuman(loggedSec),
      totalFormatted: targetSec > 0 ? formatDurationHuman(targetSec) : `${tasksTotal} Tasks`,
      remainingFormatted: targetSec > 0 ? formatDurationHuman(remainingSec) : `${tasksTotal - tasksCompleted} Left`,
      barStartLabel: '0h (Start)',
      barCurrentLabel: `${formatDurationHuman(loggedSec)} Studied`,
      barTotalLabel: targetSec > 0 ? `${formatDurationHuman(targetSec)} Goal` : `${tasksTotal} Milestones`,
      ctaZeroText: 'Use the Focus Timer, Quick Log, or AI Screen Companion to track studying!',
      ctaDoneText: 'Study Goal Completed! 🏆',
      percent,
      current: targetSec > 0 ? loggedSec : tasksCompleted,
      total: targetSec > 0 ? targetSec : Math.max(1, tasksTotal),
      remaining: targetSec > 0 ? remainingSec : Math.max(0, tasksTotal - tasksCompleted),
      tasksCompleted,
      tasksTotal,
    };
  }

  // Default: Video Course
  const watchedSec = c.currentProgressSeconds || 0;
  const totalSec = Math.max(1, c.totalDurationSeconds || 1);
  const remainingSec = Math.max(0, totalSec - watchedSec);
  const percent = Math.min(100, Math.round((watchedSec / totalSec) * 100));

  return {
    type: COURSE_TYPES.VIDEO,
    badgeText: c.platform || 'YouTube Course',
    badgeIcon: 'youtube',
    badgeColor: 'bg-red-500/10 text-red-400 border-red-500/20',
    durationBadgeText: `${(totalSec / 3600).toFixed(1)} Hours Course`,
    progressLabelCurrent: 'Current Progress:',
    progressLabelTotal: 'Total Duration:',
    progressLabelRemaining: 'Remaining:',
    currentFormatted: formatSeconds(watchedSec),
    totalFormatted: formatSeconds(totalSec),
    remainingFormatted: formatSeconds(remainingSec),
    barStartLabel: '00:00:00 (Start)',
    barCurrentLabel: `${formatSeconds(watchedSec)} Watched`,
    barTotalLabel: `${formatSeconds(totalSec)} (Finish)`,
    ctaZeroText: 'Upload your first screenshot or start a timer to begin tracking!',
    ctaDoneText: 'Course Completed! 🏆',
    percent,
    current: watchedSec,
    total: totalSec,
    remaining: remainingSec,
    tasksCompleted,
    tasksTotal,
  };
}

// ================= DAILY LOG & SESSION TRACKING =================

function recalculateDailyLog(dayLog) {
  if (!dayLog) return;
  const sessions = Array.isArray(dayLog.sessions) ? dayLog.sessions : [];
  dayLog.totalSeconds = sessions.reduce((acc, s) => acc + Math.max(0, s.deltaSeconds || 0), 0);
}

/**
 * Unified study session logger for all methods (manual, timer, pomodoro, pdf_pages, screenshot, ai_study_companion).
 */
function logStudySession({
  courseId,
  deltaSeconds = 0,
  method = 'manual',
  studyMode = 'general',
  pagesRead = 0,
  newPage = null,
  notes = '',
  screenshotUrl = null,
  oldProgress = null,
  newProgress = null,
}) {
  const course = state.courses.find((c) => c.id === courseId) || getActiveCourse();
  const sec = Math.max(0, Math.round(deltaSeconds));
  const todayStr = getTodayDateString();

  if (!state.dailyLogs[todayStr]) {
    state.dailyLogs[todayStr] = { date: todayStr, totalSeconds: 0, sessions: [] };
  }

  // Advance course metrics where applicable
  if (course) {
    if (course.type === COURSE_TYPES.PDF) {
      if (newPage !== null && !isNaN(newPage)) {
        course.currentPage = Math.min(course.totalPages || newPage, Math.max(0, Math.round(newPage)));
      } else if (pagesRead > 0) {
        course.currentPage = Math.min(course.totalPages || 99999, (course.currentPage || 0) + pagesRead);
      }
      if (sec > 0) {
        course.currentProgressSeconds = (course.currentProgressSeconds || 0) + sec;
      }
      // Auto-mark PDF chapters reached
      const curPage = course.currentPage || 0;
      if (curPage > 0 && Array.isArray(course.tasks)) {
        course.tasks.forEach((t) => {
          if (t.pageNumber > 0 && t.pageNumber <= curPage && !t.completed) {
            t.completed = true;
            t.completedAt = new Date().toISOString();
          }
        });
      }
    } else if (course.type === COURSE_TYPES.GENERAL && sec > 0) {
      course.currentProgressSeconds = (course.currentProgressSeconds || 0) + sec;
    }
    course.lastUpdated = new Date().toISOString();
  }

  if (sec > 0 || pagesRead > 0) {
    const modeMeta = STUDY_MODE_LABELS[studyMode] || STUDY_MODE_LABELS.general;
    const defaultNoteParts = [modeMeta.label];
    if (pagesRead > 0) defaultNoteParts.push(`+${pagesRead} page${pagesRead !== 1 ? 's' : ''}`);
    if (sec > 0) defaultNoteParts.push(formatDurationHuman(sec));

    state.dailyLogs[todayStr].sessions.unshift({
      id: 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      courseId: course ? course.id : null,
      courseTitle: course ? course.title : 'General Study',
      courseType: course ? (course.type || 'video') : 'general',
      deltaSeconds: sec,
      pagesRead: pagesRead > 0 ? pagesRead : 0,
      studyMode,
      oldProgress,
      newProgress,
      screenshotUrl,
      timestamp: new Date().toISOString(),
      method,
      notes: notes || defaultNoteParts.join(' • '),
    });
    recalculateDailyLog(state.dailyLogs[todayStr]);
  }
}

function getTodayStudySeconds() {
  const todayStr = getTodayDateString();
  const storedSec = state.dailyLogs[todayStr]?.totalSeconds || 0;
  // Live bonus seconds from active AI screen monitor session (not yet archived to sessions[])
  const liveAiSec = state.aiMonitor?.isRunning ? (state.aiMonitor.focusedSec || 0) : 0;
  return storedSec + liveAiSec;
}

function calculateStreakDays() {
  let streak = 0;
  const todaySeconds = getTodayStudySeconds();
  const currentCheck = new Date();
  if (todaySeconds === 0) {
    currentCheck.setDate(currentCheck.getDate() - 1);
  }

  while (true) {
    const dateStr = getLocalDateString(currentCheck);
    const daySec = dateStr === getTodayDateString() ? todaySeconds : (state.dailyLogs[dateStr]?.totalSeconds || 0);
    if (daySec > 0) {
      streak++;
      currentCheck.setDate(currentCheck.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function getPast7DaysData() {
  const days = [];
  const today = new Date();
  const todayStr = getTodayDateString();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const dateStr = getLocalDateString(d);
    const totalSec = dateStr === todayStr ? getTodayStudySeconds() : (state.dailyLogs[dateStr]?.totalSeconds || 0);
    const hours = Number((totalSec / 3600).toFixed(2));
    const dayName = i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' });

    days.push({
      dateStr,
      label: dayName,
      hours,
      totalSec,
      isToday: i === 0,
    });
  }
  return days;
}

// ================= PERSISTENCE & SERVER SYNC =================

function isCourseValidForSave(course) {
  if (!course || !course.id || !course.title) return false;
  const type = course.type || COURSE_TYPES.VIDEO;
  if (type === COURSE_TYPES.VIDEO) {
    return (course.totalDurationSeconds || 0) > 1;
  }
  if (type === COURSE_TYPES.PDF) {
    return (course.totalPages || 0) >= 1;
  }
  return true; // general study can have 0 target hours and any number of tasks
}

function cacheStateLocally() {
  try {
    localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(state.courses));
    localStorage.setItem(STORAGE_KEYS.DAILY_LOGS, JSON.stringify(state.dailyLogs));
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    localStorage.setItem(STORAGE_KEYS.STUDY_COMPANION, JSON.stringify(state.studyCompanion));
    if (state.activeCourseId) {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_COURSE, state.activeCourseId);
    }
  } catch (e) {
    console.error('Failed to save state to localStorage:', e);
  }
}

function applyServerState(s) {
  if (!s || !Array.isArray(s.courses) || s.courses.length === 0) return false;
  if (state.aiMonitor?.isRunning) return false; // Never clobber an active live monitoring session

  state.courses = s.courses.map(normalizeCourse);
  state.dailyLogs = s.dailyLogs || {};
  if (s.settings) {
    state.settings = {
      ...DEFAULT_SETTINGS,
      ...s.settings,
      memeFocus: { ...DEFAULT_MEMEFOCUS_SETTINGS, ...(s.settings.memeFocus || {}) },
    };
  }
  if (s.studyCompanion) {
    const freshDefaults = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION));
    state.studyCompanion = {
      ...freshDefaults,
      ...s.studyCompanion,
      // Always start currentSession clean when idle so stale server sessions don't pollute next session
      currentSession: freshDefaults.currentSession,
    };
  }
  state.activeCourseId = (s.activeCourseId && state.courses.some((c) => c.id === s.activeCourseId))
    ? s.activeCourseId
    : state.courses[0].id;

  cacheStateLocally();
  return true;
}

function loadState() {
  try {
    localStorage.removeItem('streampulse_courses_v1');
    localStorage.removeItem('streampulse_daily_logs_v1');
    localStorage.removeItem('streampulse_courses_v2');
    localStorage.removeItem('streampulse_daily_logs_v2');
  } catch (e) {}

  try {
    state.authToken = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN) || null;
    const uData = localStorage.getItem(STORAGE_KEYS.AUTH_USER);
    state.user = uData ? JSON.parse(uData) : null;
  } catch (e) {
    state.authToken = null;
    state.user = null;
  }

  try {
    const cData = localStorage.getItem(STORAGE_KEYS.COURSES);
    const parsed = cData ? JSON.parse(cData) : CLEAN_DEFAULT_COURSES;
    state.courses = Array.isArray(parsed) && parsed.length > 0
      ? parsed.map(normalizeCourse)
      : JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  } catch (e) {
    state.courses = JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  }

  try {
    const lData = localStorage.getItem(STORAGE_KEYS.DAILY_LOGS);
    state.dailyLogs = lData ? JSON.parse(lData) : {};
  } catch (e) {
    state.dailyLogs = {};
  }

  try {
    const sData = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    const parsedSettings = sData ? JSON.parse(sData) : {};
    state.settings = {
      ...DEFAULT_SETTINGS,
      ...parsedSettings,
      memeFocus: { ...DEFAULT_MEMEFOCUS_SETTINGS, ...(parsedSettings.memeFocus || {}) },
    };
  } catch (e) {
    state.settings = { ...DEFAULT_SETTINGS, memeFocus: { ...DEFAULT_MEMEFOCUS_SETTINGS } };
  }

  try {
    const aData = localStorage.getItem(STORAGE_KEYS.ACTIVE_COURSE);
    state.activeCourseId = (aData && state.courses.some((c) => c.id === aData))
      ? aData
      : (state.courses[0]?.id || null);
  } catch (e) {
    state.activeCourseId = state.courses[0]?.id || null;
  }

  try {
    const scData = localStorage.getItem(STORAGE_KEYS.STUDY_COMPANION);
    state.studyCompanion = scData
      ? { ...JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION)), ...JSON.parse(scData) }
      : JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION));
  } catch (e) {
    state.studyCompanion = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION));
  }

  syncWithServer();
}

async function syncWithServer() {
  if (state.aiMonitor?.isRunning) return; // Active monitoring owns state; avoid overwriting on tab focus
  try {
    const baseUrl = getApiBaseUrl();

    if (state.authToken) {
      const res = await fetch(`${baseUrl}/api/user/state`, {
        headers: { Authorization: `Bearer ${state.authToken}` },
      }).catch(() => null);

      if (res && res.ok) {
        const result = await res.json().catch(() => null);
        if (result && result.success && result.state && applyServerState(result.state)) {
          if (typeof renderAll === 'function') renderAll();
        }
      } else if (res && res.status === 401) {
        state.authToken = null;
        state.user = null;
        localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
        localStorage.removeItem(STORAGE_KEYS.AUTH_USER);
        if (typeof updateUserAuthUI === 'function') updateUserAuthUI();
      }
      return;
    }

    const res = await fetch(`${baseUrl}/api/state`).catch(() => null);
    if (!res || !res.ok) return;

    const result = await res.json().catch(() => null);
    if (result && result.exists && result.data && applyServerState(result.data)) {
      if (typeof renderAll === 'function') renderAll();
    }
  } catch (err) {}
}

function saveState() {
  if (!state.courses || state.courses.length === 0 || !isCourseValidForSave(state.courses[0])) {
    return;
  }

  cacheStateLocally();

  try {
    const baseUrl = getApiBaseUrl();
    const payload = {
      courses: state.courses,
      dailyLogs: state.dailyLogs,
      settings: state.settings,
      studyCompanion: state.studyCompanion,
      activeCourseId: state.activeCourseId,
      clientToday: getTodayDateString(),
      updatedAt: new Date().toISOString(),
    };

    if (state.authToken) {
      fetch(`${baseUrl}/api/user/state`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${state.authToken}`,
        },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } else {
      fetch(`${baseUrl}/api/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }
  } catch (e) {}
}

function exportBackupJSON() {
  const backup = {
    courses: state.courses,
    dailyLogs: state.dailyLogs,
    settings: state.settings,
    studyCompanion: state.studyCompanion,
    version: '4.0',
    exportedAt: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `streampulse-backup-${getTodayDateString()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleImportJSON(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (data.courses) state.courses = data.courses.map(normalizeCourse);
      if (data.dailyLogs) state.dailyLogs = data.dailyLogs;
      if (data.settings) state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
      if (data.studyCompanion) state.studyCompanion = { ...state.studyCompanion, ...data.studyCompanion };
      state.activeCourseId = state.courses[0]?.id || null;

      saveState();
      if (typeof renderAll === 'function') renderAll();
      showToast('Backup imported successfully!', 'success');
    } catch (err) {
      showToast('Failed to parse backup JSON file: ' + err.message, 'error');
    }
  };
  reader.readAsText(file);
}

function resetToFreshZero() {
  if (!confirm('Reset all progress and start completely fresh at 0 hours?')) return;
  state.courses = JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  state.dailyLogs = {};
  state.activeCourseId = state.courses[0].id;
  saveState();
  if (typeof renderAll === 'function') renderAll();
  window.closeModal('modalSettings');
  showToast('Progress reset cleanly to 0%.', 'info');
}
