/**
 * StreamPulse Main Entrypoint, Navigation Tabs & Event Bindings
 */

window.switchMainTab = function (tab) {
  state.activeMainTab = tab;

  const views = {
    roadmap: document.getElementById('viewRoadmap'),
    pdf_reader: document.getElementById('viewPdfReader'),
    companion: document.getElementById('viewStudyCompanion'),
    memefocus: document.getElementById('viewMemeFocus'),
  };
  const tabs = {
    roadmap: document.getElementById('navTabRoadmap'),
    pdf_reader: document.getElementById('navTabPdfReader'),
    companion: document.getElementById('navTabCompanion'),
    memefocus: document.getElementById('navTabMemeFocus'),
  };

  Object.entries(views).forEach(([key, el]) => {
    el?.classList.toggle('hidden', key !== tab);
  });

  Object.entries(tabs).forEach(([key, btn]) => {
    if (!btn) return;
    btn.className = key === tab
      ? 'flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition bg-indigo-600 text-white shadow-sm shrink-0'
      : 'flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition text-slate-300 hover:text-white hover:bg-slate-800/80 group shrink-0';
  });

  if (tab === 'companion') {
    if (typeof renderStudyCompanionHub === 'function') renderStudyCompanionHub();
    OllamaVisionService.checkStatus();
  } else if (tab === 'pdf_reader') {
    if (typeof window.syncPdfReaderSidebar === 'function') window.syncPdfReaderSidebar();
  } else if (tab === 'memefocus') {
    if (typeof MemeFocusEngine !== 'undefined') {
      MemeFocusEngine.syncSettingsUI();
      MemeFocusEngine.renderClipsLibrary();
      MemeFocusEngine.renderMemeGallery();
    }
  } else {
    renderAll();
  }

  refreshIcons();
};

function setupEventListeners() {
  document.getElementById('courseSelect')?.addEventListener('change', (e) => {
    state.activeCourseId = e.target.value;
    saveState();
    renderAll();
  });

  document.getElementById('btnOpenNewCourse')?.addEventListener('click', () => window.openCourseForm(null));
  document.getElementById('btnEditCourse')?.addEventListener('click', () => window.openCourseForm(state.activeCourseId));
  document.getElementById('btnOpenScreenshot')?.addEventListener('click', window.openScreenshotModal);
  document.getElementById('btnOpenTimer')?.addEventListener('click', () => window.openModal('modalTimer'));
  document.getElementById('btnOpenSettings')?.addEventListener('click', () => {
    const goalInput = document.getElementById('settingDailyGoal');
    const keyInput = document.getElementById('settingGeminiApiKey');
    if (goalInput) goalInput.value = state.settings.dailyGoalHours || 2.5;
    if (keyInput) keyInput.value = state.settings.geminiApiKey || '';
    window.openModal('modalSettings');
  });

  // Task filtering tabs
  const setTab = (filter, activeBtnId) => {
    state.taskFilter = filter;
    ['tabAllTasks', 'tabIncompleteTasks', 'tabCompletedTasks'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.className = id === activeBtnId
          ? 'px-3 py-1.5 rounded-lg bg-indigo-600 text-white transition'
          : 'px-3 py-1.5 rounded-lg text-slate-400 hover:text-white transition';
      }
    });
    const course = getActiveCourse();
    if (course) renderTasksList(course);
    refreshIcons();
  };

  document.getElementById('tabAllTasks')?.addEventListener('click', () => setTab('all', 'tabAllTasks'));
  document.getElementById('tabIncompleteTasks')?.addEventListener('click', () => setTab('incomplete', 'tabIncompleteTasks'));
  document.getElementById('tabCompletedTasks')?.addEventListener('click', () => setTab('completed', 'tabCompletedTasks'));

  // Chapters & Outline Importer
  document.getElementById('tabBtnFetchUrl')?.addEventListener('click', () => window.switchChapterModalTab('fetch'));
  document.getElementById('tabBtnManualPaste')?.addEventListener('click', () => window.switchChapterModalTab('manual'));
  document.getElementById('btnDoFetchYouTube')?.addEventListener('click', () => {
    fetchYouTubeCourseData(document.getElementById('youtubeFetchUrlInput')?.value);
  });
  document.getElementById('youtubeFetchUrlInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      fetchYouTubeCourseData(e.target.value);
    }
  });
  document.getElementById('btnConfirmApplyFetched')?.addEventListener('click', applyFetchedChaptersToCourse);
  document.getElementById('btnOpenPasteChapters')?.addEventListener('click', window.openPasteChaptersModal);
  document.getElementById('btnOpenAddTask')?.addEventListener('click', window.openAddTaskModal);

  document.getElementById('btnSampleChapters')?.addEventListener('click', () => {
    const course = getActiveCourse();
    const textarea = document.getElementById('rawChaptersInput');
    if (!textarea) return;
    if (course?.type === COURSE_TYPES.PDF) {
      textarea.value = 'Page 1 - Chapter 1: Introduction & Terminology\nPage 28 - Chapter 2: Core Principles\nPage 75 - Chapter 3: Worked Examples\nPage 140 - Chapter 4: Practice Exercises';
      document.getElementById('chaptersPreviewCount').textContent = 'Found 4 items';
    } else if (course?.type === COURSE_TYPES.GENERAL) {
      textarea.value = 'Read lecture summary notes\nComplete Problem Set 1\nSolve past exam questions\nReview weak concepts with Active Recall';
      document.getElementById('chaptersPreviewCount').textContent = 'Found 4 items';
    } else {
      textarea.value = '00:00:00 - Introduction & Foundations\n01:30:00 - Fundamentals & Core Concepts\n03:15:00 - Practical Exercises\n05:00:00 - Project Part 1';
      document.getElementById('chaptersPreviewCount').textContent = 'Found 4 items';
    }
  });

  document.getElementById('rawChaptersInput')?.addEventListener('input', (e) => {
    const course = getActiveCourse();
    const count = course?.type === COURSE_TYPES.VIDEO
      ? parseYouTubeChapters(e.target.value).length
      : parseStudyOutline(e.target.value, course?.type || 'pdf').length;
    const countEl = document.getElementById('chaptersPreviewCount');
    if (countEl) countEl.textContent = `Found ${count} items`;
  });

  document.getElementById('btnSaveImportedChapters')?.addEventListener('click', saveImportedChapters);
  document.getElementById('btnSaveCourseForm')?.addEventListener('click', saveCourseForm);
  document.getElementById('btnDeleteCourse')?.addEventListener('click', deleteActiveCourse);
  document.getElementById('btnSaveCourseNotes')?.addEventListener('click', window.saveCourseNotes);

  // Timer & Quick Log listeners
  document.getElementById('btnToggleTimer')?.addEventListener('click', toggleLiveTimer);
  document.getElementById('btnPdfReaderTimerToggle')?.addEventListener('click', toggleLiveTimer);
  document.getElementById('btnResetTimer')?.addEventListener('click', resetLiveTimer);
  document.getElementById('btnLogTimerSession')?.addEventListener('click', logTimerSessionToToday);

  // Built-in PDF file picker & dropzone
  const pdfDrop = document.getElementById('pdfReaderDropZone');
  const pdfInput = document.getElementById('pdfLocalFileInput');
  pdfDrop?.addEventListener('click', () => pdfInput?.click());
  document.getElementById('btnPickPdfFile')?.addEventListener('click', () => pdfInput?.click());
  pdfInput?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) window.handleLocalPdfSelect(e.target.files[0]);
  });
  pdfDrop?.addEventListener('dragover', (e) => { e.preventDefault(); pdfDrop.classList.add('border-cyan-500'); });
  pdfDrop?.addEventListener('dragleave', () => pdfDrop.classList.remove('border-cyan-500'));
  pdfDrop?.addEventListener('drop', (e) => {
    e.preventDefault();
    pdfDrop.classList.remove('border-cyan-500');
    if (e.dataTransfer.files?.[0]) window.handleLocalPdfSelect(e.dataTransfer.files[0]);
  });

  // Settings & Backup
  document.getElementById('btnSaveSettings')?.addEventListener('click', () => {
    const goal = parseFloat(document.getElementById('settingDailyGoal')?.value) || 2.5;
    const key = document.getElementById('settingGeminiApiKey')?.value.trim();
    state.settings.dailyGoalHours = Math.max(0.5, goal);
    state.settings.geminiApiKey = key;
    saveState();
    window.closeModal('modalSettings');
    renderAll();
    showToast('Settings saved!', 'success');
  });

  document.getElementById('btnExportBackup')?.addEventListener('click', exportBackupJSON);
  document.getElementById('btnQuickBackup')?.addEventListener('click', exportBackupJSON);
  document.getElementById('importFileInput')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleImportJSON(e.target.files[0]);
  });
  document.getElementById('btnResetDemoData')?.addEventListener('click', resetToFreshZero);

  // Screenshot Dropzone & Crop
  const dropzone = document.getElementById('dropzoneArea');
  const fileInput = document.getElementById('fileInput');
  dropzone?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', (e) => { if (e.target.files?.[0]) handleScreenshotFile(e.target.files[0]); });
  dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('border-indigo-500', 'bg-indigo-950/20'); });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('border-indigo-500', 'bg-indigo-950/20'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('border-indigo-500', 'bg-indigo-950/20');
    if (e.dataTransfer.files?.[0]) handleScreenshotFile(e.dataTransfer.files[0]);
  });

  setupImageCropSelector();
  document.getElementById('btnRemoveImage')?.addEventListener('click', (e) => { e.stopPropagation(); resetScanModalUI(); });
  document.getElementById('scanCourseSelect')?.addEventListener('change', (e) => {
    state.scan.targetCourseId = e.target.value;
    resetScanModalUI();
  });
  document.getElementById('scanCurrentTimestamp')?.addEventListener('input', updateScanDeltaPreview);
  document.getElementById('btnSaveScreenshotProgress')?.addEventListener('click', saveScreenshotProgress);

  // User dropdown click-outside close
  document.addEventListener('click', (e) => {
    const btn = document.getElementById('btnUserProfile');
    const dropdown = document.getElementById('userMenuDropdown');
    if (dropdown && !dropdown.classList.contains('hidden')) {
      if (!dropdown.contains(e.target) && !btn?.contains(e.target)) dropdown.classList.add('hidden');
    }
  });

  // Global Escape key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      [
        'modalAuth', 'modalAiMonitor', 'modalScreenshot', 'modalPasteChapters',
        'modalCourse', 'modalTimer', 'modalSettings', 'modalLightbox',
        'modalVisionTest', 'modalAddReward', 'modalCorrectActivity',
        'modalUpdatePages', 'modalQuickLog', 'modalAddTask',
      ].forEach((id) => window.closeModal(id));
      document.getElementById('userMenuDropdown')?.classList.add('hidden');
      if (typeof MemeFocusEngine !== 'undefined' && MemeFocusEngine.phase !== 'idle') {
        MemeFocusEngine.dismissOverlay();
      }
    }
  });

  // MemeFocus custom media file picker & quick toggle bindings
  document.getElementById('memeCustomFileInput')?.addEventListener('change', (e) => {
    if (e.target.files?.length && typeof MemeFocusEngine !== 'undefined') {
      MemeFocusEngine.addCustomClips(e.target.files);
      e.target.value = '';
    }
  });
  document.getElementById('hubMemeFocusQuickToggle')?.addEventListener('change', (e) => {
    if (typeof MemeFocusEngine !== 'undefined') {
      MemeFocusEngine.getConfig().enabled = !!e.target.checked;
      saveState();
      MemeFocusEngine.syncSettingsUI();
    }
  });

  // Global Ctrl+V screenshot paste
  window.addEventListener('paste', (e) => {
    const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          const visionModal = document.getElementById('modalVisionTest');
          if (visionModal && !visionModal.classList.contains('hidden')) {
            handleVisionTestFile(file);
          } else {
            window.openScreenshotModal();
            handleScreenshotFile(file);
          }
          break;
        }
      }
    }
  });
}

async function initApp() {
  try {
    loadState();
    window.setTimerMode('pomodoro', 25, 5);
    renderAll();
    setupEventListeners();
    await checkAuthStatus();
    if (typeof MemeFocusEngine !== 'undefined') {
      await MemeFocusEngine.init();
    }
    OllamaVisionService.checkStatus().catch(() => {});
  } catch (err) {
    console.error('StreamPulse init error:', err);
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('focus', () => {
    if (typeof syncWithServer === 'function') syncWithServer();
  });
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && typeof syncWithServer === 'function') syncWithServer();
  });
}
