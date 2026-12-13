/**
 * DeepStudy Pomodoro/Stopwatch Timer, Tasks, Notes & YouTube/Outline Importer
 */

window.setTimerMode = function (mode, focusMin = 25, breakMin = 5) {
  if (state.timer.isRunning) {
    clearInterval(state.timer.intervalId);
    state.timer.isRunning = false;
  }
  state.timer.mode = mode;
  state.timer.pomodoroFocusMinutes = focusMin;
  state.timer.pomodoroBreakMinutes = breakMin;
  state.timer.pomodoroPhase = 'focus';
  state.timer.remainingSeconds = focusMin * 60;
  state.timer.seconds = 0;

  ['timerModeStopwatch', 'timerModePom25', 'timerModePom50'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const isSel = (id === 'timerModeStopwatch' && mode === 'stopwatch') ||
      (id === 'timerModePom25' && mode === 'pomodoro' && focusMin === 25) ||
      (id === 'timerModePom50' && mode === 'pomodoro' && focusMin === 50);
    el.className = isSel
      ? 'flex-1 py-1.5 px-2 rounded-lg bg-indigo-600 text-white text-xs font-bold transition'
      : 'flex-1 py-1.5 px-2 rounded-lg text-slate-400 hover:text-white text-xs font-semibold transition';
  });

  updateTimerDisplayUI();
};

function updateTimerDisplayUI() {
  const displaySec = state.timer.mode === 'pomodoro' ? state.timer.remainingSeconds : state.timer.seconds;
  const formatted = formatSeconds(displaySec);

  const digits = document.getElementById('timerDigits');
  if (digits) digits.textContent = formatted;
  const readerDigits = document.getElementById('pdfReaderTimerDigits');
  if (readerDigits) readerDigits.textContent = formatted;

  const btnText = document.getElementById('btnToggleTimerText');
  if (btnText) btnText.textContent = state.timer.isRunning ? 'Pause Timer' : (state.timer.seconds > 0 ? 'Resume Timer' : 'Start Timer');
  const readerBtn = document.getElementById('btnPdfReaderTimerToggle');
  if (readerBtn) readerBtn.textContent = state.timer.isRunning ? 'Pause Focus' : (state.timer.seconds > 0 ? 'Resume' : 'Start Focus');

  const statusLabel = document.getElementById('timerStatusLabel');
  if (statusLabel) {
    if (!state.timer.isRunning) {
      statusLabel.textContent = state.timer.mode === 'pomodoro'
        ? `Pomodoro (${state.timer.pomodoroFocusMinutes}m / ${state.timer.pomodoroBreakMinutes}m) Ready`
        : 'Stopwatch Ready';
    } else if (state.timer.mode === 'pomodoro') {
      statusLabel.textContent = state.timer.pomodoroPhase === 'break' ? '☕ Break Time — Relax!' : '🔥 Pomodoro Focus Active!';
    } else {
      statusLabel.textContent = 'Timer Running • Keep studying!';
    }
  }

  const navPill = document.getElementById('navActiveTimerPill');
  const navDigits = document.getElementById('navActiveTimerText');
  if (navPill && navDigits) {
    const show = state.timer.isRunning || state.timer.seconds > 0;
    navPill.classList.toggle('hidden', !show);
    navPill.classList.toggle('flex', show);
    navDigits.textContent = formatSeconds(displaySec, false);
  }
}

function toggleLiveTimer() {
  if (state.timer.isRunning) {
    clearInterval(state.timer.intervalId);
    state.timer.isRunning = false;
  } else {
    state.timer.isRunning = true;
    state.timer.intervalId = setInterval(() => {
      if (state.timer.mode === 'pomodoro') {
        if (state.timer.pomodoroPhase === 'focus') state.timer.seconds++;
        state.timer.remainingSeconds = Math.max(0, state.timer.remainingSeconds - 1);
        if (state.timer.remainingSeconds === 0) {
          if (state.settings.soundEffects !== false) playGentleChime();
          if (state.timer.pomodoroPhase === 'focus') {
            state.timer.pomodoroPhase = 'break';
            state.timer.remainingSeconds = state.timer.pomodoroBreakMinutes * 60;
            showToast(`Pomodoro Focus Complete! Take a ${state.timer.pomodoroBreakMinutes}-minute break.`, 'success', 6000);
          } else {
            state.timer.pomodoroPhase = 'focus';
            state.timer.remainingSeconds = state.timer.pomodoroFocusMinutes * 60;
            showToast('Break over! Ready for next focus block.', 'info', 5000);
            toggleLiveTimer();
          }
        }
      } else {
        state.timer.seconds++;
      }
      updateTimerDisplayUI();
    }, 1000);
  }
  updateTimerDisplayUI();
}

function resetLiveTimer() {
  clearInterval(state.timer.intervalId);
  state.timer.isRunning = false;
  state.timer.seconds = 0;
  state.timer.pomodoroPhase = 'focus';
  state.timer.remainingSeconds = (state.timer.pomodoroFocusMinutes || 25) * 60;
  updateTimerDisplayUI();
}

function logTimerSessionToToday() {
  const sec = state.timer.seconds;
  if (sec < 60) return showToast('Record at least 1 minute of focus time before logging.', 'warning');

  const course = getActiveCourse();
  const studyMode = document.getElementById('timerStudyModeSelect')?.value || (course?.type === COURSE_TYPES.PDF ? 'reading' : 'general');
  const pagesRead = Math.max(0, parseInt(document.getElementById('timerPagesReadInput')?.value || '0', 10));

  logStudySession({
    courseId: course?.id, deltaSeconds: sec, pagesRead,
    method: state.timer.mode === 'pomodoro' ? 'pomodoro' : 'timer', studyMode,
    notes: `${state.timer.mode === 'pomodoro' ? 'Pomodoro' : 'Study Timer'}: ${formatDurationHuman(sec)}${pagesRead > 0 ? ` • +${pagesRead} pages` : ''}`,
  });

  if (document.getElementById('timerPagesReadInput')) document.getElementById('timerPagesReadInput').value = 0;
  resetLiveTimer();
  saveState();
  window.closeModal('modalTimer');
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
  showToast(`Logged +${formatDurationHuman(sec)} to today's study log!`, 'success');
}

window.toggleTask = function (courseId, taskId) {
  const course = state.courses.find((c) => c.id === courseId);
  const task = (course?.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  task.completed = !task.completed;
  task.completedAt = task.completed ? new Date().toISOString() : null;
  course._allowTaskEdit = true;
  saveState();
  renderAll();
  if (task.completed && window.confetti && typeof confetti === 'function') confetti({ particleCount: 30, spread: 50, origin: { y: 0.7 } });
};

window.jumpToProgress = function (courseId, targetValue) {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) return;
  course._manualEditAt = Date.now();
  course.lastUpdated = new Date().toISOString();

  if (course.type === COURSE_TYPES.PDF) {
    const oldPage = course.currentPage || 0;
    const newPage = Math.max(0, Math.min(course.totalPages || targetValue, targetValue));
    course.currentPage = newPage;
    (course.tasks || []).forEach((t) => { if (t.pageNumber > 0 && t.pageNumber <= newPage && !t.completed) { t.completed = true; t.completedAt = new Date().toISOString(); } });
    if (newPage > oldPage) {
      logStudySession({ courseId: course.id, deltaSeconds: 0, pagesRead: newPage - oldPage, newPage, method: 'manual', studyMode: 'reading', notes: `Jumped to Page ${newPage}` });
    }
  } else {
    const oldSec = course.currentProgressSeconds || 0;
    const delta = Math.max(0, targetValue - oldSec);
    course.currentProgressSeconds = targetValue;
    (course.tasks || []).forEach((t) => { if (t.timestampSeconds <= targetValue && !t.completed) { t.completed = true; t.completedAt = new Date().toISOString(); } });
    if (delta > 0) logStudySession({ courseId: course.id, deltaSeconds: delta, method: 'manual', studyMode: course.type === COURSE_TYPES.VIDEO ? 'video' : 'general', notes: `Jumped progress to ${formatSeconds(targetValue)}` });
  }
  saveState();
  renderAll();
};

window.deleteTask = function (courseId, taskId) {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course || !confirm('Remove this chapter/task?')) return;
  course.tasks = (course.tasks || []).filter((t) => t.id !== taskId);
  course._allowTaskEdit = true;
  saveState();
  renderAll();
};

window.openAddTaskModal = function () {
  const course = getActiveCourse();
  if (!course) return;
  const isPdf = course.type === COURSE_TYPES.PDF, isGeneral = course.type === COURSE_TYPES.GENERAL;
  document.getElementById('addTaskTitleInput').value = '';
  const posWrap = document.getElementById('addTaskPositionWrap');
  const posLabel = document.getElementById('addTaskPositionLabel');
  const posInput = document.getElementById('addTaskPositionInput');
  if (isGeneral) posWrap?.classList.add('hidden');
  else {
    posWrap?.classList.remove('hidden');
    if (posLabel) posLabel.textContent = isPdf ? 'Chapter Page Number' : 'Timestamp (HH:MM:SS)';
    if (posInput) {
      posInput.placeholder = isPdf ? 'e.g. 42' : '02:30:00';
      posInput.value = isPdf ? String(course.currentPage || 1) : formatSeconds(course.currentProgressSeconds || 0);
    }
  }
  window.openModal('modalAddTask');
  setTimeout(() => document.getElementById('addTaskTitleInput')?.focus(), 50);
};

window.saveNewSingleTask = function () {
  const course = getActiveCourse();
  if (!course) return;
  const title = document.getElementById('addTaskTitleInput')?.value.trim();
  const posRaw = document.getElementById('addTaskPositionInput')?.value.trim() || '0';
  if (!title) return showToast('Please enter a title.', 'warning');

  const newTask = { id: 't_' + Date.now(), title, timestampSeconds: 0, pageNumber: 0, completed: false, completedAt: null };
  if (course.type === COURSE_TYPES.PDF) {
    const p = Math.max(0, parseInt(posRaw, 10) || 0);
    newTask.pageNumber = p;
    newTask.completed = p > 0 && p <= (course.currentPage || 0);
    course.tasks.push(newTask);
    course.tasks.sort((a, b) => (a.pageNumber || 0) - (b.pageNumber || 0));
  } else if (course.type === COURSE_TYPES.VIDEO) {
    const sec = parseTimestamp(posRaw);
    newTask.title = `${formatSeconds(sec)} - ${title}`;
    newTask.timestampSeconds = sec;
    newTask.completed = sec <= (course.currentProgressSeconds || 0);
    course.tasks.push(newTask);
    course.tasks.sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  } else {
    course.tasks.push(newTask);
  }
  course._allowTaskEdit = true;
  saveState();
  window.closeModal('modalAddTask');
  renderAll();
  showToast('Task added!', 'success');
};

window.saveCourseNotes = function () {
  const course = getActiveCourse();
  const textarea = document.getElementById('courseNotesTextarea');
  if (!course || !textarea) return;
  course.notes = textarea.value;
  course.lastUpdated = new Date().toISOString();
  saveState();
  showToast('Study notes saved!', 'success');
};

let fetchedYouTubeData = null;

window.switchChapterModalTab = function (tab) {
  const fetchSec = document.getElementById('sectionFetchUrl'), manualSec = document.getElementById('sectionManualPaste');
  const btnFetch = document.getElementById('tabBtnFetchUrl'), btnManual = document.getElementById('tabBtnManualPaste');
  if (tab === 'fetch') {
    fetchSec?.classList.remove('hidden'); manualSec?.classList.add('hidden');
    if (btnFetch) btnFetch.className = 'flex-1 py-2 rounded-lg bg-indigo-600 text-white transition flex items-center justify-center gap-1.5';
    if (btnManual) btnManual.className = 'flex-1 py-2 rounded-lg text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5';
  } else {
    fetchSec?.classList.add('hidden'); manualSec?.classList.remove('hidden');
    if (btnFetch) btnFetch.className = 'flex-1 py-2 rounded-lg text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5';
    if (btnManual) btnManual.className = 'flex-1 py-2 rounded-lg bg-indigo-600 text-white transition flex items-center justify-center gap-1.5';
  }
};

window.openPasteChaptersModal = function () {
  const course = getActiveCourse();
  const rawInput = document.getElementById('rawChaptersInput');
  if (rawInput) {
    rawInput.value = '';
    rawInput.placeholder = course?.type === COURSE_TYPES.PDF
      ? 'Page 1 - Chapter 1: Introduction\nPage 24 - Chapter 2: Core Theory\nPage 68 - Chapter 3: Practice Problems'
      : course?.type === COURSE_TYPES.GENERAL
      ? 'Review Lecture Notes\nSolve Problem Set 1\nComplete Practice Exam'
      : '00:00:00 - Introduction\n01:15:30 - Setup & Foundations';
  }
  const countEl = document.getElementById('chaptersPreviewCount');
  if (countEl) countEl.textContent = 'Found 0 items';
  document.getElementById('youtubeFetchUrlInput').value = '';
  document.getElementById('fetchResultCard')?.classList.add('hidden');
  document.getElementById('fetchLoadingIndicator')?.classList.add('hidden');
  fetchedYouTubeData = null;
  window.switchChapterModalTab(course && course.type !== COURSE_TYPES.VIDEO ? 'manual' : 'fetch');
  window.openModal('modalPasteChapters');
};

async function fetchYouTubeCourseData(url) {
  if (!url || !url.trim()) return showToast('Please enter a valid YouTube video URL.', 'warning');
  const loading = document.getElementById('fetchLoadingIndicator'), resultCard = document.getElementById('fetchResultCard');
  loading?.classList.remove('hidden');
  resultCard?.classList.add('hidden');
  try {
    const response = await fetch(`${getApiBaseUrl()}/api/fetch-youtube?url=${encodeURIComponent(url.trim())}`);
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Server returned ${response.status}`);
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Failed to extract video details');
    fetchedYouTubeData = data;
    document.getElementById('fetchedVideoTitle').textContent = data.title;
    document.getElementById('fetchedVideoDuration').textContent = data.durationFormatted;
    document.getElementById('fetchedChaptersCount').textContent = `${data.chaptersCount} chapters detected`;
    const listEl = document.getElementById('fetchedChaptersPreviewList');
    if (listEl) {
      listEl.innerHTML = data.chapters.length === 0
        ? '<div class="text-amber-400 py-1 font-sans">No timestamp chapters found. Use Manual Paste instead.</div>'
        : data.chapters.map((c) => `<div class="flex items-center justify-between py-0.5 border-b border-slate-900 last:border-0"><span class="text-indigo-400 font-bold whitespace-nowrap">${escapeHtml(c.timeStr)}</span><span class="text-slate-300 truncate ml-2 text-right">${escapeHtml(c.title)}</span></div>`).join('');
    }
    resultCard?.classList.remove('hidden');
    refreshIcons();
  } catch (err) {
    showToast(`Could not fetch YouTube video: ${err.message}`, 'error', 5000);
  } finally {
    loading?.classList.add('hidden');
  }
}

function applyFetchedChaptersToCourse() {
  if (!fetchedYouTubeData) return;
  const course = getActiveCourse();
  if (!course) return;
  if (document.getElementById('chkApplyFetchedMeta')?.checked) {
    if (fetchedYouTubeData.title) course.title = fetchedYouTubeData.title;
    if (fetchedYouTubeData.durationSeconds > 0) course.totalDurationSeconds = fetchedYouTubeData.durationSeconds;
  }
  if (fetchedYouTubeData.chapters?.length > 0) {
    const currentSec = course.currentProgressSeconds || 0;
    course.tasks = fetchedYouTubeData.chapters.map((ch) => ({ ...ch, completed: ch.timestampSeconds <= currentSec, completedAt: ch.timestampSeconds <= currentSec ? new Date().toISOString() : null }));
    course._allowTaskEdit = true;
  }
  saveState();
  window.closeModal('modalPasteChapters');
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
}

function saveImportedChapters() {
  const course = getActiveCourse();
  if (!course) return;
  const rawText = document.getElementById('rawChaptersInput')?.value || '';
  let parsed = [];
  if (course.type === COURSE_TYPES.PDF) {
    parsed = parseStudyOutline(rawText, 'pdf');
    const curPage = course.currentPage || 0;
    parsed.forEach((t) => { if (t.pageNumber > 0 && t.pageNumber <= curPage) { t.completed = true; t.completedAt = new Date().toISOString(); } });
  } else if (course.type === COURSE_TYPES.GENERAL) {
    parsed = parseStudyOutline(rawText, 'general');
  } else {
    parsed = parseYouTubeChapters(rawText);
    const currentSec = course.currentProgressSeconds || 0;
    parsed.forEach((t) => { if (t.timestampSeconds <= currentSec) { t.completed = true; t.completedAt = new Date().toISOString(); } });
  }
  if (parsed.length === 0) return showToast('No chapters or topics recognized in text.', 'warning');
  course.tasks = parsed;
  course._allowTaskEdit = true;
  saveState();
  window.closeModal('modalPasteChapters');
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
}
