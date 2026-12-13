/**
 * DeepStudy Application State Store & Course Metadata Engine
 * Supports Video Courses, PDF / Book Reading, and General Study Projects
 */

const STORAGE_KEYS = {
  COURSES: 'deepstudy_courses_v4',
  DAILY_LOGS: 'deepstudy_daily_logs_v4',
  SETTINGS: 'deepstudy_settings_v4',
  ACTIVE_COURSE: 'deepstudy_active_course_v4',
  AUTH_TOKEN: 'deepstudy_auth_token_v4',
  AUTH_USER: 'deepstudy_auth_user_v4',
  STUDY_COMPANION: 'deepstudy_study_companion_v4',
};

const LEGACY_STORAGE_KEYS = {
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

// Screen-only MemeFocus configuration (no camera or microphone tracking)
const DEFAULT_MEMEFOCUS_SETTINGS = {
  enabled: true,
  chaosMode: false,
  chaosCount: 3,
  gracePeriodSec: 3,
  soundEnabled: true,
  triggerOnAiDistraction: true,
  triggerOnInactive: true,
  triggerOnTabSwitch: false,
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

// ================= GLOBAL APPLICATION STATE =================
let state = {
  user: null,
  authToken: null,
  courses: [],
  activeCourseId: null,
  dailyLogs: {},
  settings: { ...DEFAULT_SETTINGS },
  taskFilter: 'all',
  editingCourseId: null,

  activeMainTab: 'roadmap',
  activeCompanionSubTab: 'timeline',
  selectedTopicFilter: 'ALL',

  studyCompanion: JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION)),

  timer: {
    isRunning: false,
    mode: 'pomodoro',
    pomodoroFocusMinutes: 25,
    pomodoroBreakMinutes: 5,
    pomodoroPhase: 'focus',
    remainingSeconds: 1500,
    seconds: 0,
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

    if (targetSec > 0) percent = Math.min(100, Math.round((loggedSec / targetSec) * 100));
    else if (tasksTotal > 0) percent = Math.round((tasksCompleted / tasksTotal) * 100);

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

function recalculateDailyLog(dayLog) {
  if (!dayLog) return;
  const sessions = Array.isArray(dayLog.sessions) ? dayLog.sessions : [];
  dayLog.totalSeconds = sessions.reduce((acc, s) => acc + Math.max(0, s.deltaSeconds || 0), 0);
}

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

  if (course) {
    if (course.type === COURSE_TYPES.PDF) {
      if (newPage !== null && !isNaN(newPage)) {
        course.currentPage = Math.min(course.totalPages || newPage, Math.max(0, Math.round(newPage)));
      } else if (pagesRead > 0) {
        course.currentPage = Math.min(course.totalPages || 99999, (course.currentPage || 0) + pagesRead);
      }
      if (sec > 0) course.currentProgressSeconds = (course.currentProgressSeconds || 0) + sec;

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
  const liveAiSec = state.aiMonitor?.isRunning ? (state.aiMonitor.focusedSec || 0) : 0;
  return storedSec + liveAiSec;
}

function calculateStreakDays() {
  let streak = 0;
  const todaySeconds = getTodayStudySeconds();
  const currentCheck = new Date();
  if (todaySeconds === 0) currentCheck.setDate(currentCheck.getDate() - 1);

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
    days.push({
      dateStr,
      label: i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' }),
      hours: Number((totalSec / 3600).toFixed(2)),
      totalSec,
      isToday: i === 0,
    });
  }
  return days;
}
