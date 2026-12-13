/**
 * DeepStudy Course CRUD, Page Updater, Built-in PDF Workspace & Quick Logger
 */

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
  if (!title) return showToast('Please enter a title for your course, book, or study subject.', 'warning');

  let coursePatch = { title, type, _manualEditAt: Date.now(), lastUpdated: new Date().toISOString() };

  if (type === COURSE_TYPES.PDF) {
    const totalPages = Math.max(1, parseInt(document.getElementById('courseFormTotalPages')?.value || '100', 10));
    const currentPage = Math.min(totalPages, Math.max(0, parseInt(document.getElementById('courseFormCurrentPage')?.value || '0', 10)));
    const source = document.getElementById('courseFormPdfSource')?.value.trim() || 'PDF / Book';
    coursePatch = { ...coursePatch, totalPages, currentPage, platform: source };
  } else if (type === COURSE_TYPES.GENERAL) {
    const hrs = parseFloat(document.getElementById('courseFormTargetHours')?.value || '0');
    const subject = document.getElementById('courseFormGeneralSubject')?.value.trim() || 'General Study';
    coursePatch = { ...coursePatch, totalDurationSeconds: !isNaN(hrs) && hrs > 0 ? Math.round(hrs * 3600) : 0, platform: subject };
  } else {
    const durationSec = parseTimestamp(document.getElementById('courseFormDuration')?.value.trim());
    if (durationSec <= 0) return showToast('Please enter a valid video duration (e.g. 10:00:00 or 10h).', 'warning');
    const progressSec = parseTimestamp(document.getElementById('courseFormCurrentProgress')?.value.trim());
    const platform = document.getElementById('courseFormPlatform')?.value || 'YouTube';
    coursePatch = { ...coursePatch, totalDurationSeconds: durationSec, currentProgressSeconds: Math.min(durationSec, progressSec), platform };
  }

  if (state.editingCourseId) {
    const c = state.courses.find((x) => x.id === state.editingCourseId);
    if (c) {
      Object.assign(c, coursePatch);
      if (type === COURSE_TYPES.PDF && Array.isArray(c.tasks)) {
        const tot = c.totalPages || 1, curP = c.currentPage || 0;
        c.tasks.forEach((t, idx) => {
          if (t.pageNumber > tot) t.pageNumber = Math.max(1, Math.min(tot, Math.round(((idx + 1) / (c.tasks.length + 1)) * tot)));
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
  if (!state.editingCourseId || !confirm('Are you sure you want to delete this study item and its tasks?')) return;
  state.courses = state.courses.filter((c) => c.id !== state.editingCourseId);
  if (state.courses.length === 0) state.courses = JSON.parse(JSON.stringify(CLEAN_DEFAULT_COURSES));
  state.activeCourseId = state.courses[0].id;
  saveState();
  window.closeModal('modalCourse');
  renderAll();
  showToast('Study material deleted.', 'info');
}

window.openUpdatePagesModal = function () {
  const course = getActiveCourse();
  if (!course) return;
  const currentPage = course.currentPage || 0;
  document.getElementById('pageModalCourseTitle').textContent = course.title;
  document.getElementById('pageModalTotalLabel').textContent = `of ${course.totalPages || 100} pages`;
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
  const maxPages = getActiveCourse()?.totalPages || 99999;
  input.value = String(Math.min(maxPages, Math.max(0, (parseInt(input.value || '0', 10) || 0) + delta)));
  window.updatePageDeltaPreview();
};

window.updatePageDeltaPreview = function () {
  const oldPage = getActiveCourse()?.currentPage || 0;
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
    courseId: course.id, deltaSeconds: minutes * 60, pagesRead, newPage, method: 'pdf_pages', studyMode: 'reading',
    notes: note || `Read ${pagesRead > 0 ? `+${pagesRead} pages (Page ${oldPage} → ${newPage})` : `Page ${newPage}`}${minutes > 0 ? ` • ${minutes}m` : ''}`,
  });
  saveState();
  window.closeModal('modalUpdatePages');
  renderAll();
  showToast(`Saved Page ${newPage}${minutes > 0 ? ` & +${minutes}m reading time` : ''}!`, 'success');
};

window.openCourseInPdfReader = function () { window.switchMainTab('pdf_reader'); };

window.handleLocalPdfSelect = function (file) {
  if (!file || file.type !== 'application/pdf') return showToast('Please select a valid PDF document (.pdf).', 'warning');
  if (state.pdfReader.objectUrl) try { URL.revokeObjectURL(state.pdfReader.objectUrl); } catch (e) {}

  const blobUrl = URL.createObjectURL(file);
  state.pdfReader.fileName = file.name;
  state.pdfReader.objectUrl = blobUrl;

  const frame = document.getElementById('pdfReaderFrame');
  if (frame) { frame.src = blobUrl; frame.classList.remove('hidden'); }
  document.getElementById('pdfReaderEmpty')?.classList.add('hidden');
  const fileLabel = document.getElementById('pdfReaderFileName');
  if (fileLabel) fileLabel.textContent = file.name;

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
  if (active) {
    const titleEl = document.getElementById('pdfReaderCourseTitle');
    const pageInput = document.getElementById('pdfReaderCurrentPageInput');
    const totalBadge = document.getElementById('pdfReaderTotalPagesBadge');
    const notesArea = document.getElementById('pdfReaderNotesArea');
    if (titleEl) titleEl.textContent = active.title;
    if (pageInput) pageInput.value = active.currentPage || 0;
    if (totalBadge) totalBadge.textContent = active.type === COURSE_TYPES.PDF ? `/ ${active.totalPages || 100} Pages` : 'Pages / Unit';
    if (notesArea) notesArea.value = active.notes || '';
  }
  if (typeof updateTimerDisplayUI === 'function') updateTimerDisplayUI();
};

window.savePdfReaderCheckpoint = function () {
  const active = getActiveCourse();
  if (!active) return;
  const oldPage = active.currentPage || 0;
  const newPage = Math.max(0, parseInt(document.getElementById('pdfReaderCurrentPageInput')?.value || '0', 10));
  const pagesDelta = Math.max(0, newPage - oldPage);
  active.notes = document.getElementById('pdfReaderNotesArea')?.value ?? active.notes ?? '';
  const timerSec = state.timer.seconds || 0;
  if (active.type === COURSE_TYPES.PDF) active._manualEditAt = Date.now();

  if (timerSec >= 60 || pagesDelta > 0) {
    logStudySession({
      courseId: active.id, deltaSeconds: timerSec >= 60 ? timerSec : 0, pagesRead: pagesDelta,
      newPage: active.type === COURSE_TYPES.PDF ? newPage : null, method: 'pdf_pages', studyMode: 'reading',
      notes: `PDF Reader: ${pagesDelta > 0 ? `+${pagesDelta} pages (p.${newPage})` : `Reviewed p.${newPage}`}${timerSec >= 60 ? ` • ${formatDurationHuman(timerSec)}` : ''}`,
    });
    if (timerSec >= 60 && typeof resetLiveTimer === 'function') resetLiveTimer();
    showToast('Saved PDF page & study time!', 'success');
  } else {
    if (active.type === COURSE_TYPES.PDF) active.currentPage = Math.min(active.totalPages || newPage, newPage);
    showToast('Saved notes & page bookmark!', 'success');
  }
  saveState();
  renderAll();
};

window.openQuickLogModal = function () {
  const select = document.getElementById('quickLogCourseSelect');
  if (select) {
    select.innerHTML = '';
    state.courses.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id; opt.textContent = c.title;
      if (c.id === state.activeCourseId) opt.selected = true;
      select.appendChild(opt);
    });
  }
  const active = getActiveCourse();
  const modeSel = document.getElementById('quickLogStudyMode');
  if (modeSel && active) modeSel.value = active.type === COURSE_TYPES.PDF ? 'reading' : active.type === COURSE_TYPES.VIDEO ? 'video' : 'problem_solving';
  document.getElementById('quickLogMinutes').value = 30;
  document.getElementById('quickLogPagesRead').value = 0;
  document.getElementById('quickLogNotes').value = '';
  window.toggleQuickLogPdfFields();
  window.openModal('modalQuickLog');
};

window.toggleQuickLogPdfFields = function () {
  const cid = document.getElementById('quickLogCourseSelect')?.value;
  const course = state.courses.find((c) => c.id === cid) || getActiveCourse();
  document.getElementById('quickLogPagesWrap')?.classList.toggle('hidden', course?.type !== COURSE_TYPES.PDF);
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

  if (minutes <= 0 && pagesRead <= 0) return showToast('Please enter at least 1 minute or 1 page read.', 'warning');
  logStudySession({ courseId, deltaSeconds: minutes * 60, pagesRead, method: 'manual', studyMode, notes });
  saveState();
  window.closeModal('modalQuickLog');
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 55, spread: 60, origin: { y: 0.6 } });
  showToast(`Logged ${minutes > 0 ? formatDurationHuman(minutes * 60) : ''}${pagesRead > 0 ? ` (+${pagesRead} pages)` : ''} to today!`, 'success');
};
