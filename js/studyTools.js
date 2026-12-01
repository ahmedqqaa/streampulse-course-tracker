/**
 * StreamPulse Normal Studying Tools
 * PDF/Book Page Progress, Built-in PDF Workspace, Pomodoro/Focus Timer,
 * Quick Session Logger, Study Notes, & Outline Importers
 */

// ================= COURSE / STUDY ITEM CRUD (Video, PDF/Book, General Study) =================

window.setCourseFormType = function (type) {
  const radioInput = document.getElementById('courseFormType');
  if (radioInput) radioInput.value = type;

  ['video', 'pdf', 'general'].forEach((t) => {
    const btn = document.getElementById(`typeBtn_${t}`);
    if (!btn) return;
    btn.className = t === type
      ? 'flex-1 py-2 px-2.5 rounded-xl border border-indigo-500 bg-indigo-600/25 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition'
      : 'flex-1 py-2 px-2.5 rounded-xl border border-slate-700/80 bg-slate-900/60 text-slate-400 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition';
  });

  document.getElementById('courseFieldsVideo')?.classList.toggle('hidden', type !== COURSE_TYPES.VIDEO);
  document.getElementById('courseFieldsPdf')?.classList.toggle('hidden', type !== COURSE_TYPES.PDF);
  document.getElementById('courseFieldsGeneral')?.classList.toggle('hidden', type !== COURSE_TYPES.GENERAL);
};

window.openCourseForm = function (courseId = null) {
  state.editingCourseId = courseId;
  const modalTitle = document.getElementById('courseModalTitle');
  const deleteBtn = document.getElementById('btnDeleteCourse');
  const titleInput = document.getElementById('courseFormTitle');

  if (courseId) {
    const c = state.courses.find((x) => x.id === courseId);
    if (!c) return;
    const type = c.type || COURSE_TYPES.VIDEO;
    if (modalTitle) modalTitle.textContent = 'Edit Study Material';
    deleteBtn?.classList.remove('hidden');
    if (titleInput) titleInput.value = c.title;
    window.setCourseFormType(type);

    if (type === COURSE_TYPES.PDF) {
      document.getElementById('courseFormTotalPages').value = c.totalPages || 100;
      document.getElementById('courseFormCurrentPage').value = c.currentPage || 0;
      document.getElementById('courseFormPdfSource').value = c.platform || 'PDF Textbook';
    } else if (type === COURSE_TYPES.GENERAL) {
      document.getElementById('courseFormTargetHours').value = c.totalDurationSeconds ? (c.totalDurationSeconds / 3600).toFixed(1) : '';
      document.getElementById('courseFormGeneralSubject').value = c.platform || 'General Study';
    } else {
      document.getElementById('courseFormDuration').value = formatSeconds(c.totalDurationSeconds);
      document.getElementById('courseFormPlatform').value = c.platform || 'YouTube';
      document.getElementById('courseFormCurrentProgress').value = formatSeconds(c.currentProgressSeconds || 0);
    }
  } else {
    if (modalTitle) modalTitle.textContent = 'Add Study Material';
    deleteBtn?.classList.add('hidden');
    if (titleInput) titleInput.value = '';
    window.setCourseFormType(COURSE_TYPES.PDF);
    document.getElementById('courseFormTotalPages').value = 250;
    document.getElementById('courseFormCurrentPage').value = 0;
    document.getElementById('courseFormPdfSource').value = 'PDF / Textbook';
    document.getElementById('courseFormTargetHours').value = '10';
    document.getElementById('courseFormGeneralSubject').value = 'Problem Solving / Notes';
    document.getElementById('courseFormDuration').value = '10:00:00';
    document.getElementById('courseFormPlatform').value = 'YouTube';
    document.getElementById('courseFormCurrentProgress').value = '00:00:00';
  }

  window.openModal('modalCourse');
};

function saveCourseForm() {
  const title = document.getElementById('courseFormTitle')?.value.trim();
  const type = document.getElementById('courseFormType')?.value || COURSE_TYPES.VIDEO;

  if (!title) {
    showToast('Please enter a title for your course, book, or study subject.', 'warning');
    return;
  }

  let coursePatch = { title, type, _manualEditAt: Date.now(), lastUpdated: new Date().toISOString() };

  if (type === COURSE_TYPES.PDF) {
    const totalPages = Math.max(1, parseInt(document.getElementById('courseFormTotalPages')?.value || '100', 10));
    const currentPage = Math.min(totalPages, Math.max(0, parseInt(document.getElementById('courseFormCurrentPage')?.value || '0', 10)));
    const source = document.getElementById('courseFormPdfSource')?.value.trim() || 'PDF / Book';
    coursePatch = { ...coursePatch, totalPages, currentPage, platform: source };
  } else if (type === COURSE_TYPES.GENERAL) {
    const hrs = parseFloat(document.getElementById('courseFormTargetHours')?.value || '0');
    const subject = document.getElementById('courseFormGeneralSubject')?.value.trim() || 'General Study';
    coursePatch = {
      ...coursePatch,
      totalDurationSeconds: !isNaN(hrs) && hrs > 0 ? Math.round(hrs * 3600) : 0,
      platform: subject,
    };
  } else {
    const durationSec = parseTimestamp(document.getElementById('courseFormDuration')?.value.trim());
    if (durationSec <= 0) {
      showToast('Please enter a valid video duration (e.g. 10:00:00 or 10h).', 'warning');
      return;
    }
    const progressSec = parseTimestamp(document.getElementById('courseFormCurrentProgress')?.value.trim());
    const platform = document.getElementById('courseFormPlatform')?.value || 'YouTube';
    coursePatch = {
      ...coursePatch,
      totalDurationSeconds: durationSec,
      currentProgressSeconds: Math.min(durationSec, progressSec),
      platform,
    };
  }

  if (state.editingCourseId) {
    const c = state.courses.find((x) => x.id === state.editingCourseId);
    if (c) {
      Object.assign(c, coursePatch);
      if (type === COURSE_TYPES.PDF && Array.isArray(c.tasks)) {
        const tot = c.totalPages || 1;
        const curP = c.currentPage || 0;
        // Rescale/clamp tasks if totalPages was lowered below existing chapter milestones
        c.tasks.forEach((t, idx) => {
          if (t.pageNumber > tot) {
            t.pageNumber = Math.max(1, Math.min(tot, Math.round(((idx + 1) / (c.tasks.length + 1)) * tot)));
          }
          if (t.pageNumber > 0 && t.pageNumber <= curP) {
            t.completed = true;
            t.completedAt = t.completedAt || new Date().toISOString();
          }
        });
        c._allowTaskEdit = true;
      }
    }
  } else {
    const newId = 'course_' + Date.now();
    const defaultTasks = type === COURSE_TYPES.PDF
      ? [
          { id: 't_' + Date.now() + '_1', title: 'Part 1 - Foundations & Setup', pageNumber: 1, timestampSeconds: 0, completed: (coursePatch.currentPage || 0) > 1, completedAt: null },
          { id: 't_' + Date.now() + '_2', title: 'Part 2 - Core Concepts', pageNumber: Math.max(2, Math.round(coursePatch.totalPages * 0.33)), timestampSeconds: 0, completed: (coursePatch.currentPage || 0) >= Math.round(coursePatch.totalPages * 0.33), completedAt: null },
          { id: 't_' + Date.now() + '_3', title: 'Part 3 - Practice & Summary', pageNumber: Math.max(3, Math.round(coursePatch.totalPages * 0.66)), timestampSeconds: 0, completed: (coursePatch.currentPage || 0) >= Math.round(coursePatch.totalPages * 0.66), completedAt: null },
        ]
      : type === COURSE_TYPES.GENERAL
      ? [
          { id: 't_' + Date.now() + '_1', title: 'Review key concepts & definitions', timestampSeconds: 0, completed: false, completedAt: null },
          { id: 't_' + Date.now() + '_2', title: 'Practice exercises / problem set', timestampSeconds: 0, completed: false, completedAt: null },
          { id: 't_' + Date.now() + '_3', title: 'Self-test with Active Recall', timestampSeconds: 0, completed: false, completedAt: null },
        ]
      : [
          { id: 't_' + Date.now() + '_1', title: '00:00:00 - Introduction & Foundations', timestampSeconds: 0, completed: (coursePatch.currentProgressSeconds || 0) > 0, completedAt: null },
          { id: 't_' + Date.now() + '_2', title: `${formatSeconds(Math.round(coursePatch.totalDurationSeconds * 0.5))} - Core Modules`, timestampSeconds: Math.round(coursePatch.totalDurationSeconds * 0.5), completed: (coursePatch.currentProgressSeconds || 0) >= coursePatch.totalDurationSeconds * 0.5, completedAt: null },
        ];

    state.courses.push(normalizeCourse({ id: newId, notes: '', ...coursePatch, tasks: defaultTasks }));
    state.activeCourseId = newId;
  }

  saveState();
  window.closeModal('modalCourse');
  renderAll();
  showToast('Study material saved!', 'success');
}

function deleteActiveCourse() {
  if (!state.editingCourseId) return;
  if (!confirm('Are you sure you want to delete this study item and its tasks?')) return;

  state.courses = state.courses.filter((c) => c.id !== state.editingCourseId);
  if (state.courses.length === 0) {
    state.courses = JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  }
  state.activeCourseId = state.courses[0].id;
  saveState();
  window.closeModal('modalCourse');
  renderAll();
  showToast('Study material deleted.', 'info');
}

// ================= PDF / BOOK PAGE PROGRESS UPDATER =================

window.openUpdatePagesModal = function () {
  const course = getActiveCourse();
  if (!course) return;

  const currentPage = course.currentPage || 0;
  const totalPages = course.totalPages || 100;
  document.getElementById('pageModalCourseTitle').textContent = course.title;
  document.getElementById('pageModalTotalLabel').textContent = `of ${totalPages} pages`;
  document.getElementById('pageModalNewPage').value = currentPage;
  document.getElementById('pageModalPreviousVal').textContent = `Current: Page ${currentPage}`;
  document.getElementById('pageModalMinutes').value = state.timer.seconds >= 60 ? Math.round(state.timer.seconds / 60) : 25;
  document.getElementById('pageModalNote').value = '';
  window.updatePageDeltaPreview();
  window.openModal('modalUpdatePages');
};

window.quickStepPages = function (delta) {
  const input = document.getElementById('pageModalNewPage');
  if (!input) return;
  const course = getActiveCourse();
  const maxPages = course?.totalPages || 99999;
  const cur = parseInt(input.value || '0', 10);
  input.value = String(Math.min(maxPages, Math.max(0, cur + delta)));
  window.updatePageDeltaPreview();
};

window.updatePageDeltaPreview = function () {
  const course = getActiveCourse();
  const oldPage = course?.currentPage || 0;
  const newPage = Math.max(0, parseInt(document.getElementById('pageModalNewPage')?.value || '0', 10));
  const delta = Math.max(0, newPage - oldPage);
  const el = document.getElementById('pageModalDeltaPreview');
  if (el) el.textContent = `+${delta} page${delta !== 1 ? 's' : ''}`;
};

window.savePageProgress = function () {
  const course = getActiveCourse();
  if (!course) return;

  const oldPage = course.currentPage || 0;
  const newPage = Math.min(course.totalPages || 99999, Math.max(0, parseInt(document.getElementById('pageModalNewPage')?.value || '0', 10)));
  const minutes = Math.max(0, parseInt(document.getElementById('pageModalMinutes')?.value || '0', 10));
  const note = document.getElementById('pageModalNote')?.value.trim() || '';
  const pagesRead = Math.max(0, newPage - oldPage);

  course._manualEditAt = Date.now();
  logStudySession({
    courseId: course.id,
    deltaSeconds: minutes * 60,
    pagesRead,
    newPage,
    method: 'pdf_pages',
    studyMode: 'reading',
    notes: note || `Read ${pagesRead > 0 ? `+${pagesRead} pages (Page ${oldPage} → ${newPage})` : `Page ${newPage}`}${minutes > 0 ? ` • ${minutes}m` : ''}`,
  });

  saveState();
  window.closeModal('modalUpdatePages');
  renderAll();
  showToast(`Saved Page ${newPage}${minutes > 0 ? ` & +${minutes}m reading time` : ''}!`, 'success');
};

// ================= BUILT-IN PDF READER WORKSPACE =================

window.openCourseInPdfReader = function () {
  window.switchMainTab('pdf_reader');
};

window.handleLocalPdfSelect = function (file) {
  if (!file || file.type !== 'application/pdf') {
    showToast('Please select a valid PDF document (.pdf).', 'warning');
    return;
  }

  if (state.pdfReader.objectUrl) {
    try { URL.revokeObjectURL(state.pdfReader.objectUrl); } catch (e) {}
  }

  const blobUrl = URL.createObjectURL(file);
  state.pdfReader.fileName = file.name;
  state.pdfReader.objectUrl = blobUrl;

  const frame = document.getElementById('pdfReaderFrame');
  const empty = document.getElementById('pdfReaderEmpty');
  const fileLabel = document.getElementById('pdfReaderFileName');
  if (frame) {
    frame.src = blobUrl;
    frame.classList.remove('hidden');
  }
  empty?.classList.add('hidden');
  if (fileLabel) fileLabel.textContent = file.name;

  // Auto-sync title/notes if current study item is a PDF
  const active = getActiveCourse();
  if (active && active.type === COURSE_TYPES.PDF) {
    document.getElementById('pdfReaderCurrentPageInput').value = active.currentPage || 0;
    document.getElementById('pdfReaderTotalPagesBadge').textContent = `/ ${active.totalPages || 100} Pages`;
    document.getElementById('pdfReaderNotesArea').value = active.notes || '';
  }

  showToast(`Opened "${file.name}". Ready for focused reading!`, 'success');
};

window.syncPdfReaderSidebar = function () {
  const active = getActiveCourse();
  const titleEl = document.getElementById('pdfReaderCourseTitle');
  const pageInput = document.getElementById('pdfReaderCurrentPageInput');
  const totalBadge = document.getElementById('pdfReaderTotalPagesBadge');
  const notesArea = document.getElementById('pdfReaderNotesArea');

  if (active) {
    if (titleEl) titleEl.textContent = active.title;
    if (pageInput) pageInput.value = active.currentPage || 0;
    if (totalBadge) totalBadge.textContent = active.type === COURSE_TYPES.PDF ? `/ ${active.totalPages || 100} Pages` : 'Pages / Unit';
    if (notesArea) notesArea.value = active.notes || '';
  }
  updateTimerDisplayUI();
};

window.savePdfReaderCheckpoint = function () {
  const active = getActiveCourse();
  if (!active) return;

  const oldPage = active.currentPage || 0;
  const newPage = Math.max(0, parseInt(document.getElementById('pdfReaderCurrentPageInput')?.value || '0', 10));
  const pagesDelta = Math.max(0, newPage - oldPage);
  const notesVal = document.getElementById('pdfReaderNotesArea')?.value ?? active.notes ?? '';
  active.notes = notesVal;

  const timerSec = state.timer.seconds || 0;

  if (active.type === COURSE_TYPES.PDF) {
    active._manualEditAt = Date.now();
  }

  if (timerSec >= 60 || pagesDelta > 0) {
    logStudySession({
      courseId: active.id,
      deltaSeconds: timerSec >= 60 ? timerSec : 0,
      pagesRead: pagesDelta,
      newPage: active.type === COURSE_TYPES.PDF ? newPage : null,
      method: 'pdf_pages',
      studyMode: 'reading',
      notes: `PDF Reader: ${pagesDelta > 0 ? `+${pagesDelta} pages (p.${newPage})` : `Reviewed p.${newPage}`}${timerSec >= 60 ? ` • ${formatDurationHuman(timerSec)}` : ''}`,
    });
    if (timerSec >= 60) resetLiveTimer();
    showToast('Saved PDF page & study time!', 'success');
  } else {
    if (active.type === COURSE_TYPES.PDF) active.currentPage = Math.min(active.totalPages || newPage, newPage);
    showToast('Saved notes & page bookmark!', 'success');
  }

  saveState();
  renderAll();
};

// ================= QUICK STUDY SESSION LOGGER (Normal Studying) =================

window.openQuickLogModal = function () {
  const select = document.getElementById('quickLogCourseSelect');
  if (select) {
    select.innerHTML = '';
    state.courses.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.title;
      if (c.id === state.activeCourseId) opt.selected = true;
      select.appendChild(opt);
    });
  }

  const active = getActiveCourse();
  const modeSel = document.getElementById('quickLogStudyMode');
  if (modeSel && active) {
    modeSel.value = active.type === COURSE_TYPES.PDF ? 'reading' : active.type === COURSE_TYPES.VIDEO ? 'video' : 'problem_solving';
  }
  document.getElementById('quickLogMinutes').value = 30;
  document.getElementById('quickLogPagesRead').value = 0;
  document.getElementById('quickLogNotes').value = '';
  window.toggleQuickLogPdfFields();
  window.openModal('modalQuickLog');
};

window.toggleQuickLogPdfFields = function () {
  const cid = document.getElementById('quickLogCourseSelect')?.value;
  const course = state.courses.find((c) => c.id === cid) || getActiveCourse();
  const wrap = document.getElementById('quickLogPagesWrap');
  if (wrap) wrap.classList.toggle('hidden', course?.type !== COURSE_TYPES.PDF);
};

window.setQuickLogMinutes = function (mins) {
  const input = document.getElementById('quickLogMinutes');
  if (input) input.value = mins;
};

window.saveQuickLogSession = function () {
  const courseId = document.getElementById('quickLogCourseSelect')?.value || state.activeCourseId;
  const studyMode = document.getElementById('quickLogStudyMode')?.value || 'reading';
  const minutes = Math.max(0, parseInt(document.getElementById('quickLogMinutes')?.value || '0', 10));
  const pagesRead = Math.max(0, parseInt(document.getElementById('quickLogPagesRead')?.value || '0', 10));
  const notes = document.getElementById('quickLogNotes')?.value.trim() || '';

  if (minutes <= 0 && pagesRead <= 0) {
    showToast('Please enter at least 1 minute or 1 page read.', 'warning');
    return;
  }

  logStudySession({
    courseId,
    deltaSeconds: minutes * 60,
    pagesRead,
    method: 'manual',
    studyMode,
    notes,
  });

  saveState();
  window.closeModal('modalQuickLog');
  renderAll();
  if (window.confetti && typeof confetti === 'function') {
    confetti({ particleCount: 55, spread: 60, origin: { y: 0.6 } });
  }
  showToast(`Logged ${minutes > 0 ? formatDurationHuman(minutes * 60) : ''}${pagesRead > 0 ? ` (+${pagesRead} pages)` : ''} to today!`, 'success');
};

// ================= ENHANCED POMODORO & STOPWATCH TIMER =================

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

  // Update persistent navbar mini timer badge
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
        if (state.timer.pomodoroPhase === 'focus') {
          state.timer.seconds++;
        }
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
  if (sec < 60) {
    showToast('Record at least 1 minute of focus time before logging.', 'warning');
    return;
  }

  const course = getActiveCourse();
  const studyMode = document.getElementById('timerStudyModeSelect')?.value || (course?.type === COURSE_TYPES.PDF ? 'reading' : 'general');
  const pagesRead = Math.max(0, parseInt(document.getElementById('timerPagesReadInput')?.value || '0', 10));

  logStudySession({
    courseId: course?.id,
    deltaSeconds: sec,
    pagesRead,
    method: state.timer.mode === 'pomodoro' ? 'pomodoro' : 'timer',
    studyMode,
    notes: `${state.timer.mode === 'pomodoro' ? 'Pomodoro' : 'Study Timer'}: ${formatDurationHuman(sec)}${pagesRead > 0 ? ` • +${pagesRead} pages` : ''}`,
  });

  if (document.getElementById('timerPagesReadInput')) document.getElementById('timerPagesReadInput').value = 0;
  resetLiveTimer();
  saveState();
  window.closeModal('modalTimer');
  renderAll();

  if (window.confetti && typeof confetti === 'function') {
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
  }
  showToast(`Logged +${formatDurationHuman(sec)} to today's study log!`, 'success');
}

// ================= COURSE / STUDY TASKS, NOTES & CHAPTERS =================

window.toggleTask = function (courseId, taskId) {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) return;
  const task = (course.tasks || []).find((t) => t.id === taskId);
  if (!task) return;

  task.completed = !task.completed;
  task.completedAt = task.completed ? new Date().toISOString() : null;
  course._allowTaskEdit = true;

  saveState();
  renderAll();
  if (task.completed && window.confetti && typeof confetti === 'function') {
    confetti({ particleCount: 30, spread: 50, origin: { y: 0.7 } });
  }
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
    (course.tasks || []).forEach((t) => {
      if (t.pageNumber > 0 && t.pageNumber <= newPage && !t.completed) {
        t.completed = true;
        t.completedAt = new Date().toISOString();
      }
    });
    if (newPage > oldPage) {
      logStudySession({
        courseId: course.id,
        deltaSeconds: 0,
        pagesRead: newPage - oldPage,
        newPage,
        method: 'manual',
        studyMode: 'reading',
        notes: `Jumped to Page ${newPage}`,
      });
    }
  } else {
    const oldSec = course.currentProgressSeconds || 0;
    const delta = Math.max(0, targetValue - oldSec);
    course.currentProgressSeconds = targetValue;
    (course.tasks || []).forEach((t) => {
      if (t.timestampSeconds <= targetValue && !t.completed) {
        t.completed = true;
        t.completedAt = new Date().toISOString();
      }
    });
    if (delta > 0) {
      logStudySession({
        courseId: course.id,
        deltaSeconds: delta,
        method: 'manual',
        studyMode: course.type === COURSE_TYPES.VIDEO ? 'video' : 'general',
        notes: `Jumped progress to ${formatSeconds(targetValue)}`,
      });
    }
  }

  saveState();
  renderAll();
};

window.deleteTask = function (courseId, taskId) {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) return;
  if (!confirm('Remove this chapter/task?')) return;
  course.tasks = (course.tasks || []).filter((t) => t.id !== taskId);
  course._allowTaskEdit = true;
  saveState();
  renderAll();
};

window.openAddTaskModal = function () {
  const course = getActiveCourse();
  if (!course) return;
  const isPdf = course.type === COURSE_TYPES.PDF;
  const isGeneral = course.type === COURSE_TYPES.GENERAL;

  document.getElementById('addTaskTitleInput').value = '';
  const posWrap = document.getElementById('addTaskPositionWrap');
  const posLabel = document.getElementById('addTaskPositionLabel');
  const posInput = document.getElementById('addTaskPositionInput');

  if (isGeneral) {
    posWrap?.classList.add('hidden');
  } else {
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
  if (!title) {
    showToast('Please enter a title.', 'warning');
    return;
  }

  const newTask = {
    id: 't_' + Date.now(),
    title,
    timestampSeconds: 0,
    pageNumber: 0,
    completed: false,
    completedAt: null,
  };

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
  if (!course) return;
  const textarea = document.getElementById('courseNotesTextarea');
  if (!textarea) return;
  course.notes = textarea.value;
  course.lastUpdated = new Date().toISOString();
  saveState();
  showToast('Study notes saved!', 'success');
};

// ================= YOUTUBE & OUTLINE IMPORTER =================
let fetchedYouTubeData = null;

window.switchChapterModalTab = function (tab) {
  const fetchSec = document.getElementById('sectionFetchUrl');
  const manualSec = document.getElementById('sectionManualPaste');
  const btnFetch = document.getElementById('tabBtnFetchUrl');
  const btnManual = document.getElementById('tabBtnManualPaste');

  if (tab === 'fetch') {
    fetchSec?.classList.remove('hidden');
    manualSec?.classList.add('hidden');
    if (btnFetch) btnFetch.className = 'flex-1 py-2 rounded-lg bg-indigo-600 text-white transition flex items-center justify-center gap-1.5';
    if (btnManual) btnManual.className = 'flex-1 py-2 rounded-lg text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5';
  } else {
    fetchSec?.classList.add('hidden');
    manualSec?.classList.remove('hidden');
    if (btnFetch) btnFetch.className = 'flex-1 py-2 rounded-lg text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5';
    if (btnManual) btnManual.className = 'flex-1 py-2 rounded-lg bg-indigo-600 text-white transition flex items-center justify-center gap-1.5';
  }
};

window.openPasteChaptersModal = function () {
  const course = getActiveCourse();
  const isPdfOrGen = course && course.type !== COURSE_TYPES.VIDEO;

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
  window.switchChapterModalTab(isPdfOrGen ? 'manual' : 'fetch');
  window.openModal('modalPasteChapters');
};

async function fetchYouTubeCourseData(url) {
  if (!url || !url.trim()) {
    showToast('Please enter a valid YouTube video URL.', 'warning');
    return;
  }

  const loading = document.getElementById('fetchLoadingIndicator');
  const resultCard = document.getElementById('fetchResultCard');
  loading?.classList.remove('hidden');
  resultCard?.classList.add('hidden');

  try {
    const response = await fetch(`${getApiBaseUrl()}/api/fetch-youtube?url=${encodeURIComponent(url.trim())}`);
    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || `Server returned ${response.status}`);
    }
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
    course.tasks = fetchedYouTubeData.chapters.map((ch) => ({
      ...ch,
      completed: ch.timestampSeconds <= currentSec,
      completedAt: ch.timestampSeconds <= currentSec ? new Date().toISOString() : null,
    }));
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
    parsed.forEach((t) => {
      if (t.pageNumber > 0 && t.pageNumber <= curPage) {
        t.completed = true;
        t.completedAt = new Date().toISOString();
      }
    });
  } else if (course.type === COURSE_TYPES.GENERAL) {
    parsed = parseStudyOutline(rawText, 'general');
  } else {
    parsed = parseYouTubeChapters(rawText);
    const currentSec = course.currentProgressSeconds || 0;
    parsed.forEach((t) => {
      if (t.timestampSeconds <= currentSec) {
        t.completed = true;
        t.completedAt = new Date().toISOString();
      }
    });
  }

  if (parsed.length === 0) {
    showToast('No chapters or topics recognized in text.', 'warning');
    return;
  }

  course.tasks = parsed;
  course._allowTaskEdit = true;
  saveState();
  window.closeModal('modalPasteChapters');
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
}
