/**
 * StreamPulse Unified UI Rendering Engine
 * Renders Navbar, Daily Stats, Study Material Hero, Checklists, Notes, Recent Activity & Chart
 */

function renderAll() {
  renderNavbar();
  renderDailyStats();
  renderActiveCourse();
  renderRecentActivity();
  renderChart();

  if (state.activeMainTab === 'companion' && typeof renderStudyCompanionHub === 'function') {
    renderStudyCompanionHub();
  } else if (state.activeMainTab === 'pdf_reader' && typeof window.syncPdfReaderSidebar === 'function') {
    window.syncPdfReaderSidebar();
  }

  refreshIcons();
}

function renderNavbar() {
  if (typeof updateUserAuthUI === 'function') updateUserAuthUI();

  const userXpText = document.getElementById('navUserXpText');
  const userLvlText = document.getElementById('navUserLevelText');
  if (userXpText && state.studyCompanion?.gamification) {
    userXpText.textContent = `${state.studyCompanion.gamification.xp || 0} XP`;
  }
  if (userLvlText && state.studyCompanion?.gamification) {
    userLvlText.textContent = `Lvl ${state.studyCompanion.gamification.level || 1}`;
  }

  const select = document.getElementById('courseSelect');
  if (select) {
    select.innerHTML = '';
    state.courses.forEach((c) => {
      const meta = getCourseMeta(c);
      const opt = document.createElement('option');
      opt.value = c.id;
      const prefix = c.type === COURSE_TYPES.PDF ? '📄 ' : c.type === COURSE_TYPES.GENERAL ? '📚 ' : '📺 ';
      opt.textContent = `${prefix}${c.title} (${meta ? meta.percent : 0}%)`;
      if (c.id === state.activeCourseId) opt.selected = true;
      select.appendChild(opt);
    });
  }

  const streak = calculateStreakDays();
  const streakCount = document.getElementById('streakCount');
  if (streakCount) streakCount.textContent = `${streak} ${streak === 1 ? 'Day' : 'Days'}`;

  const todaySec = getTodayStudySeconds();
  const todayHoursText = document.getElementById('todayHoursText');
  if (todayHoursText) todayHoursText.textContent = formatDurationHuman(todaySec);

  const goalHours = state.settings.dailyGoalHours || 2.5;
  const goalTargetText = document.getElementById('goalTargetText');
  if (goalTargetText) goalTargetText.textContent = `/ ${goalHours}h`;

  const todayRatio = Math.min(1, todaySec / (goalHours * 3600));
  const todayMiniBar = document.getElementById('todayMiniBar');
  if (todayMiniBar) todayMiniBar.style.width = `${Math.round(todayRatio * 100)}%`;

  if (typeof updateTimerDisplayUI === 'function') updateTimerDisplayUI();
}

function renderDailyStats() {
  const todaySec = getTodayStudySeconds();
  const goalHours = state.settings.dailyGoalHours || 2.5;
  const goalSec = goalHours * 3600;
  const ratio = Math.min(1, todaySec / goalSec);
  const pct = Math.round((todaySec / goalSec) * 100);

  const todayHoursLarge = document.getElementById('todayHoursLarge');
  if (todayHoursLarge) todayHoursLarge.textContent = formatDurationHuman(todaySec);

  const goalPercentBadge = document.getElementById('goalPercentBadge');
  if (goalPercentBadge) {
    goalPercentBadge.textContent = `${pct}% Goal`;
    goalPercentBadge.className = pct >= 100
      ? 'px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
      : 'px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
  }

  const todayVsGoalLabel = document.getElementById('todayVsGoalLabel');
  if (todayVsGoalLabel) todayVsGoalLabel.textContent = `Target: ${goalHours} hours / day`;

  const remainingSec = Math.max(0, goalSec - todaySec);
  const todayRemainingLabel = document.getElementById('todayRemainingLabel');
  if (todayRemainingLabel) {
    todayRemainingLabel.textContent = remainingSec > 0 ? `${formatDurationHuman(remainingSec)} remaining` : 'Target Achieved! 🎉';
  }

  const todayProgressBar = document.getElementById('todayProgressBar');
  if (todayProgressBar) todayProgressBar.style.width = `${Math.min(100, Math.round(ratio * 100))}%`;

  const todayStr = getTodayDateString();
  const sessionCount = state.dailyLogs[todayStr]?.sessions?.length || 0;
  const todaySessionCount = document.getElementById('todaySessionCount');
  if (todaySessionCount) {
    todaySessionCount.textContent = `${sessionCount} study session${sessionCount !== 1 ? 's' : ''} logged today`;
  }
}

function renderActiveCourse() {
  const course = getActiveCourse();
  const meta = getCourseMeta(course);
  if (!course || !meta) return;

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  setTxt('courseTitleHeader', course.title);

  const typeBadge = document.getElementById('courseTypeBadge');
  const typeBadgeIcon = document.getElementById('courseTypeBadgeIcon');
  const typeBadgeText = document.getElementById('courseTypeBadgeText');
  if (typeBadge) typeBadge.className = `px-2.5 py-0.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${meta.badgeColor}`;
  if (typeBadgeIcon) typeBadgeIcon.setAttribute('data-lucide', meta.badgeIcon);
  if (typeBadgeText) typeBadgeText.textContent = meta.badgeText;

  setTxt('courseDurationBadge', meta.durationBadgeText);
  setTxt('courseTasksCountBadge', `${meta.tasksCompleted}/${meta.tasksTotal} Tasks Completed`);

  const courseAccountName = document.getElementById('courseAccountName');
  if (courseAccountName) {
    courseAccountName.textContent = state.user?.displayName ? `${state.user.displayName}'s Account` : 'Guest Mode';
  }

  setTxt('courseLabelCurrent', meta.progressLabelCurrent);
  setTxt('courseLabelTotal', meta.progressLabelTotal);
  setTxt('courseLabelRemaining', meta.progressLabelRemaining);
  setTxt('courseWatchedTime', meta.currentFormatted);
  setTxt('courseTotalTime', meta.totalFormatted);
  setTxt('courseRemainingTime', meta.remainingFormatted);
  setTxt('coursePercentLarge', `${meta.percent}%`);

  const courseEtaText = document.getElementById('courseEtaText');
  if (courseEtaText) {
    if (meta.current === 0) {
      courseEtaText.textContent = meta.ctaZeroText;
    } else if (meta.percent >= 100) {
      courseEtaText.textContent = meta.ctaDoneText;
    } else if (meta.type === COURSE_TYPES.PDF) {
      courseEtaText.textContent = `${meta.remainingFormatted} left to finish book`;
    } else {
      const dailyAvg = state.settings.dailyGoalHours || 2.5;
      const daysLeft = Math.ceil((meta.remaining / 3600) / dailyAvg);
      courseEtaText.textContent = `Est. ~${daysLeft} day${daysLeft !== 1 ? 's' : ''} at ${dailyAvg}h/day`;
    }
  }

  // Dynamically toggle Hero CTA buttons based on study material type
  const btnUpdatePages = document.getElementById('btnHeroUpdatePages');
  const btnOpenPdfReader = document.getElementById('btnHeroOpenPdfReader');
  const btnScreenshot = document.getElementById('btnHeroScreenshot');
  const btnImportChapters = document.getElementById('btnOpenPasteChaptersText');

  if (btnUpdatePages) btnUpdatePages.classList.toggle('hidden', meta.type !== COURSE_TYPES.PDF);
  if (btnOpenPdfReader) btnOpenPdfReader.classList.toggle('hidden', meta.type !== COURSE_TYPES.PDF);
  if (btnScreenshot) btnScreenshot.classList.toggle('hidden', meta.type === COURSE_TYPES.GENERAL);
  if (btnImportChapters) {
    btnImportChapters.textContent = meta.type === COURSE_TYPES.PDF
      ? 'Import Book Chapters'
      : meta.type === COURSE_TYPES.GENERAL
      ? 'Import Study Topics'
      : 'Import YouTube Chapters';
  }

  // Notes area
  const notesArea = document.getElementById('courseNotesTextarea');
  if (notesArea && document.activeElement !== notesArea) {
    notesArea.value = course.notes || '';
  }

  updateCourseProgressBars();
  renderTasksList(course);
}

function updateCourseProgressBars() {
  const targetId = (state.aiMonitor?.isRunning && state.aiMonitor?.targetCourseId) ? state.aiMonitor.targetCourseId : state.activeCourseId;
  const course = state.courses.find((c) => c.id === targetId) || getActiveCourse();
  const meta = getCourseMeta(course);
  if (!course || !meta) return;

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  const setWidth = (id, pct) => { const el = document.getElementById(id); if (el) el.style.width = `${pct}%`; };

  // 1. Roadmap Course Progress Bar
  setWidth('courseProgressBar', meta.percent);
  setTxt('courseProgressPercent', `${meta.percent}%`);
  setTxt('coursePercentLarge', `${meta.percent}%`);
  setTxt('courseBarStartLabel', meta.barStartLabel);
  setTxt('courseBarCurrentLabel', meta.barCurrentLabel);
  setTxt('courseBarTotalLabel', meta.barTotalLabel);
  setTxt('courseWatchedTime', meta.currentFormatted);
  setTxt('courseRemainingTime', meta.remainingFormatted);
  setTxt('courseTasksCountBadge', `${meta.tasksCompleted}/${meta.tasksTotal} Tasks Completed`);

  // 2. Study Companion Hub Bar
  setWidth('hubCourseProgressBar', meta.percent);
  setTxt('hubCoursePercentBadge', `${meta.percent}%`);
  setTxt('hubCourseWatchedLabel', meta.barCurrentLabel);
  setTxt('hubCourseTotalLabel', meta.totalFormatted);
  setTxt('hubCourseRemainingLabel', `${meta.remainingFormatted} remaining`);
  document.getElementById('btnHubSetPage')?.classList.toggle('hidden', meta.type !== COURSE_TYPES.PDF);
  if (meta.type !== COURSE_TYPES.PDF || !state.aiMonitor?.isRunning) {
    document.getElementById('hubLivePagesReadPill')?.classList.add('hidden');
  }

  // 3. Today's Daily Goal Bar & Labels
  const todaySec = getTodayStudySeconds();
  const goalHours = state.settings.dailyGoalHours || 2.5;
  const goalSec = goalHours * 3600;
  const todayPct = Math.round((todaySec / goalSec) * 100);

  setWidth('todayProgressBar', Math.min(100, todayPct));
  setWidth('todayMiniBar', Math.min(100, todayPct));
  setTxt('todayHoursLarge', formatDurationHuman(todaySec));
  setTxt('todayHoursText', formatDurationHuman(todaySec));

  const goalPercentBadge = document.getElementById('goalPercentBadge');
  if (goalPercentBadge) {
    goalPercentBadge.textContent = `${todayPct}% Goal`;
    goalPercentBadge.className = todayPct >= 100
      ? 'px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
      : 'px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
  }

  const remGoal = Math.max(0, goalSec - todaySec);
  setTxt('todayRemainingLabel', remGoal > 0 ? `${formatDurationHuman(remGoal)} remaining` : 'Target Achieved! 🎉');
}

function populateHubCourseSelect() {
  const select = document.getElementById('hubTargetCourseSelect');
  if (!select) return;
  const currentVal = state.aiMonitor?.targetCourseId || state.activeCourseId || state.courses[0]?.id;
  select.innerHTML = '';
  state.courses.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.title;
    if (c.id === currentVal) opt.selected = true;
    select.appendChild(opt);
  });
}

window.handleHubCourseChange = function (courseId) {
  state.activeCourseId = courseId;
  if (!state.aiMonitor) state.aiMonitor = {};
  state.aiMonitor.targetCourseId = courseId;
  updateCourseProgressBars();
  renderActiveCourse();
};

function renderTasksList(course) {
  const container = document.getElementById('tasksListContainer');
  if (!container) return;

  const tasks = course.tasks || [];
  const completedTasks = tasks.filter((t) => t.completed);
  const incompleteTasks = tasks.filter((t) => !t.completed);

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('countAllTasks', tasks.length);
  setTxt('countIncompleteTasks', incompleteTasks.length);
  setTxt('countCompletedTasks', completedTasks.length);

  let displayTasks = tasks;
  if (state.taskFilter === 'incomplete') displayTasks = incompleteTasks;
  if (state.taskFilter === 'completed') displayTasks = completedTasks;

  if (displayTasks.length === 0) {
    container.innerHTML = `
      <div class="py-12 text-center text-slate-500">
        <i data-lucide="check-circle" class="w-10 h-10 mx-auto text-slate-600 mb-2"></i>
        <p class="text-sm">No tasks or chapters in this view.</p>
        <button onclick="window.openPasteChaptersModal()" class="mt-3 text-xs text-indigo-400 hover:text-indigo-300 font-semibold underline">
          Import Chapters / Topics Outline
        </button>
      </div>
    `;
    return;
  }

  const isPdf = course.type === COURSE_TYPES.PDF;
  const isGeneral = course.type === COURSE_TYPES.GENERAL;

  container.innerHTML = displayTasks.map((task) => {
    const isCompleted = !!task.completed;
    const isCurrent = !isCompleted && (
      isPdf
        ? (task.pageNumber > 0 && (course.currentPage || 0) >= task.pageNumber)
        : !isGeneral && ((course.currentProgressSeconds || 0) >= (task.timestampSeconds || 0))
    );

    const subMeta = isPdf
      ? (task.pageNumber > 0 ? `Page ${task.pageNumber}` : 'Reading Section')
      : isGeneral
      ? 'Study Milestone'
      : `Timestamp: ${formatSeconds(task.timestampSeconds)}`;

    const jumpVal = isPdf ? (task.pageNumber || 0) : (task.timestampSeconds || 0);
    const showJump = !isGeneral && (!isPdf || task.pageNumber > 0);

    return `
      <div class="py-3 px-3 sm:px-4 rounded-xl flex items-center justify-between gap-3 transition ${
        isCompleted
          ? 'bg-emerald-950/20 border border-emerald-500/10'
          : isCurrent
          ? 'bg-indigo-950/40 border border-indigo-500/30 ring-1 ring-indigo-500/20'
          : 'hover:bg-slate-800/40 border border-transparent'
      }">
        <div class="flex items-center gap-3.5 min-w-0">
          <button type="button" onclick="window.toggleTask('${escapeHtml(course.id)}', '${escapeHtml(task.id)}')" class="flex-shrink-0 w-6 h-6 rounded-lg flex items-center justify-center transition ${
            isCompleted ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30' : 'border border-slate-600 hover:border-indigo-400 text-transparent'
          }">
            <i data-lucide="check" class="w-4 h-4 ${isCompleted ? 'block' : 'opacity-0'}"></i>
          </button>

          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-xs sm:text-sm font-semibold truncate ${isCompleted ? 'text-slate-400 line-through' : 'text-slate-100'}">${escapeHtml(task.title)}</span>
              ${isCurrent ? '<span class="px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 animate-pulse">Current</span>' : ''}
            </div>
            <div class="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 font-mono">
              <span>${escapeHtml(subMeta)}</span>
              ${task.completedAt ? `<span>• Completed ${new Date(task.completedAt).toLocaleDateString()}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 flex-shrink-0">
          ${showJump ? `
            <button onclick="window.jumpToProgress('${escapeHtml(course.id)}', ${jumpVal})" title="Set Progress Here" class="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-mono transition">
              Jump Here
            </button>` : ''}
          <button onclick="window.deleteTask('${escapeHtml(course.id)}', '${escapeHtml(task.id)}')" title="Delete Task" class="p-1 rounded-lg text-slate-600 hover:text-red-400 transition">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function renderRecentActivity() {
  const container = document.getElementById('recentActivityList');
  if (!container) return;

  const allSessions = [];
  Object.values(state.dailyLogs).forEach((dayLog) => {
    (dayLog.sessions || []).forEach((session) => allSessions.push(session));
  });
  allSessions.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const recent = allSessions.slice(0, 8);

  if (recent.length === 0) {
    container.innerHTML = '<div class="py-8 text-center text-slate-500 text-xs">No study sessions logged yet. Start reading, use Focus Timer, or scan a screenshot!</div>';
    return;
  }

  container.innerHTML = recent.map((sess) => {
    const dateFormatted = new Date(sess.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const deltaFormatted = sess.deltaSeconds > 0 ? `+${formatDurationHuman(sess.deltaSeconds)}` : '';
    const pagesFormatted = sess.pagesRead > 0 ? `+${sess.pagesRead} pages` : '';
    const rightBadge = [deltaFormatted, pagesFormatted].filter(Boolean).join(' • ') || '+0 min';

    const modeInfo = STUDY_MODE_LABELS[sess.studyMode] || null;
    const iconName = sess.method === 'ai_study_companion'
      ? 'bot'
      : sess.method === 'pdf_pages'
      ? 'book-open'
      : (sess.method === 'timer' || sess.method === 'pomodoro')
      ? 'timer'
      : modeInfo?.icon || 'camera';

    return `
      <div class="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-slate-700/80 flex items-center justify-between gap-4 transition">
        <div class="flex items-center gap-3.5 min-w-0">
          ${sess.screenshotUrl
            ? `<div onclick="window.openLightbox('${sess.screenshotUrl}')" class="w-12 h-12 rounded-lg bg-slate-950 border border-slate-700 overflow-hidden flex-shrink-0 cursor-pointer group relative">
                 <img src="${sess.screenshotUrl}" alt="Thumbnail" class="w-full h-full object-cover group-hover:scale-110 transition duration-200" />
                 <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition"><i data-lucide="eye" class="w-3.5 h-3.5 text-white"></i></div>
               </div>`
            : `<div class="w-12 h-12 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0"><i data-lucide="${iconName}" class="w-5 h-5"></i></div>`
          }
          <div class="min-w-0">
            <h4 class="text-xs sm:text-sm font-semibold text-white truncate">${escapeHtml(sess.courseTitle || 'Study Session')}</h4>
            <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-0.5">
              <span>${escapeHtml(dateFormatted)}</span>
              <span>•</span>
              <span class="text-slate-300">${escapeHtml(sess.notes || 'Study checkpoint')}</span>
            </div>
          </div>
        </div>
        <div class="text-right flex-shrink-0">
          <div class="text-sm font-bold font-mono text-emerald-400">${escapeHtml(rightBadge)}</div>
          <span class="text-[10px] uppercase font-semibold text-slate-500">${escapeHtml((sess.method || 'log').replace(/_/g, ' '))}</span>
        </div>
      </div>
    `;
  }).join('');
}

function renderChart() {
  const canvas = document.getElementById('dailyHoursChart');
  if (!canvas) return;

  const data7 = getPast7DaysData();
  const labels = data7.map((d) => d.label);
  const values = data7.map((d) => d.hours);
  const weekTotalHours = values.reduce((a, b) => a + b, 0);
  const avgHours = (weekTotalHours / values.length).toFixed(1);
  const maxHours = Math.max(...values);
  const bestDay = data7.find((d) => d.hours === maxHours && maxHours > 0)?.label || '-';

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('dailyAvgText', `${avgHours}h / day`);
  setTxt('bestDayText', maxHours > 0 ? `${bestDay} (${maxHours}h)` : '-');
  setTxt('weekTotalText', `${weekTotalHours.toFixed(1)} hrs`);
  setTxt('streakFooterText', `🔥 ${calculateStreakDays()} Days`);

  if (typeof Chart === 'undefined') {
    canvas.style.display = 'none';
    let fallback = document.getElementById('chartFallback');
    if (!fallback) {
      fallback = document.createElement('div');
      fallback.id = 'chartFallback';
      fallback.className = 'h-full flex items-end justify-between gap-2 px-1 pt-2';
      canvas.parentNode.appendChild(fallback);
    }
    const maxVal = Math.max(state.settings.dailyGoalHours || 2.5, ...values, 1);
    fallback.innerHTML = data7.map((d) => {
      const heightPct = Math.min(100, Math.round((d.hours / maxVal) * 85));
      return `
        <div class="flex-1 flex flex-col items-center gap-1 h-full justify-end">
          <div class="text-[10px] font-mono font-bold ${d.hours > 0 ? 'text-cyan-300' : 'text-slate-600'}">${d.hours > 0 ? d.hours + 'h' : '0h'}</div>
          <div class="w-full rounded-t-lg transition-all duration-500 ${d.isToday ? 'bg-gradient-to-t from-cyan-600 to-cyan-400' : 'bg-gradient-to-t from-indigo-700 to-indigo-500'}" style="height: ${Math.max(6, heightPct)}%"></div>
          <div class="text-[10px] font-medium ${d.isToday ? 'text-cyan-300 font-bold' : 'text-slate-400'}">${d.label}</div>
        </div>
      `;
    }).join('');
    return;
  }

  canvas.style.display = 'block';
  document.getElementById('chartFallback')?.remove();

  try {
    if (dailyChartInstance) dailyChartInstance.destroy();
    dailyChartInstance = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Study Hours',
          data: values,
          backgroundColor: data7.map((d) => (d.isToday ? 'rgba(6, 182, 212, 0.85)' : 'rgba(99, 102, 241, 0.75)')),
          borderColor: data7.map((d) => (d.isToday ? 'rgba(6, 182, 212, 1)' : 'rgba(99, 102, 241, 1)')),
          borderWidth: 1.5,
          borderRadius: 8,
          borderSkipped: false,
          maxBarThickness: 36,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0e1526',
            titleColor: '#f1f5f9',
            bodyColor: '#38bdf8',
            borderColor: '#1e293b',
            borderWidth: 1,
            padding: 10,
            displayColors: false,
            callbacks: { label: (item) => `Studied: ${item.parsed.y} hours (${formatDurationHuman(item.parsed.y * 3600)})` },
          },
        },
        scales: {
          x: { grid: { display: false, drawBorder: false }, ticks: { color: '#94a3b8', font: { family: 'Inter', size: 11, weight: '500' } } },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.05)', drawBorder: false },
            ticks: { color: '#64748b', font: { family: 'JetBrains Mono', size: 10 }, stepSize: 1, callback: (v) => `${v}h` },
            beginAtZero: true,
            suggestedMax: Math.max(state.settings.dailyGoalHours || 2.5, ...values) + 0.5,
          },
        },
      },
    });
  } catch (err) {
    console.error('Chart creation error:', err);
  }
}
