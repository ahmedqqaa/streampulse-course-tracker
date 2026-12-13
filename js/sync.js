/**
 * DeepStudy Local Persistence, Legacy Key Migration & Server Sync
 */

function readStorageWithLegacy(newKey, legacyKey) {
  const v = localStorage.getItem(newKey);
  if (v !== null && v !== undefined) return v;
  const legacy = legacyKey ? localStorage.getItem(legacyKey) : null;
  if (legacy !== null && legacy !== undefined) {
    try {
      localStorage.setItem(newKey, legacy);
    } catch (e) {}
    return legacy;
  }
  return null;
}

function isCourseValidForSave(course) {
  if (!course || !course.id || !course.title) return false;
  const type = course.type || COURSE_TYPES.VIDEO;
  if (type === COURSE_TYPES.VIDEO) return (course.totalDurationSeconds || 0) > 1;
  if (type === COURSE_TYPES.PDF) return (course.totalPages || 0) >= 1;
  return true;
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
  if (state.aiMonitor?.isRunning) return false;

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
    state.authToken = readStorageWithLegacy(STORAGE_KEYS.AUTH_TOKEN, LEGACY_STORAGE_KEYS.AUTH_TOKEN) || null;
    const uData = readStorageWithLegacy(STORAGE_KEYS.AUTH_USER, LEGACY_STORAGE_KEYS.AUTH_USER);
    state.user = uData ? JSON.parse(uData) : null;
  } catch (e) {
    state.authToken = null;
    state.user = null;
  }

  try {
    const cData = readStorageWithLegacy(STORAGE_KEYS.COURSES, LEGACY_STORAGE_KEYS.COURSES);
    const parsed = cData ? JSON.parse(cData) : CLEAN_DEFAULT_COURSES;
    state.courses = Array.isArray(parsed) && parsed.length > 0
      ? parsed.map(normalizeCourse)
      : JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  } catch (e) {
    state.courses = JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  }

  try {
    const lData = readStorageWithLegacy(STORAGE_KEYS.DAILY_LOGS, LEGACY_STORAGE_KEYS.DAILY_LOGS);
    state.dailyLogs = lData ? JSON.parse(lData) : {};
  } catch (e) {
    state.dailyLogs = {};
  }

  try {
    const sData = readStorageWithLegacy(STORAGE_KEYS.SETTINGS, LEGACY_STORAGE_KEYS.SETTINGS);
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
    const aData = readStorageWithLegacy(STORAGE_KEYS.ACTIVE_COURSE, LEGACY_STORAGE_KEYS.ACTIVE_COURSE);
    state.activeCourseId = (aData && state.courses.some((c) => c.id === aData))
      ? aData
      : (state.courses[0]?.id || null);
  } catch (e) {
    state.activeCourseId = state.courses[0]?.id || null;
  }

  try {
    const scData = readStorageWithLegacy(STORAGE_KEYS.STUDY_COMPANION, LEGACY_STORAGE_KEYS.STUDY_COMPANION);
    state.studyCompanion = scData
      ? { ...JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION)), ...JSON.parse(scData) }
      : JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION));
  } catch (e) {
    state.studyCompanion = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION));
  }

  syncWithServer();
}

async function syncWithServer() {
  if (state.aiMonitor?.isRunning) return;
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
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.authToken}` },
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
  a.download = `deepstudy-backup-${getTodayDateString()}.json`;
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
