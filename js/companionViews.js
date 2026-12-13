/**
 * DeepStudy AI Hub Renderers (Timeline, Knowledge Matrix, Analytics, Coach & Rewards UI)
 */

function renderStudyCompanionHub() {
  checkInsecureContextNotice();
  if (typeof populateHubCourseSelect === 'function') populateHubCourseSelect();
  if (typeof updateCourseProgressBars === 'function') updateCourseProgressBars();
  updateCompanionLiveMetricsDisplay();
  renderCompanionSubPanels();
}

function checkInsecureContextNotice() {
  if (window.isSecureContext !== false) return;
  const alertBox = document.getElementById('hubScreenCaptureAlert');
  const titleEl = document.getElementById('hubScreenCaptureAlertTitle');
  const detailEl = document.getElementById('hubScreenCaptureAlertDetail');
  const rawEl = document.getElementById('hubScreenCaptureAlertRaw');
  const btnNewTab = document.getElementById('btnOpenNewWindowCapture');

  if (alertBox) {
    alertBox.classList.remove('hidden');
    alertBox.className = 'p-4 rounded-xl bg-amber-950/70 border border-amber-500/60 text-xs text-amber-200 flex flex-col sm:flex-row items-start justify-between gap-3';
    if (titleEl) {
      titleEl.className = 'font-bold text-amber-300 text-sm flex items-center gap-1.5';
      titleEl.innerHTML = '<i data-lucide="shield-alert" class="w-4 h-4 text-amber-400"></i> HTTPS Connection Required for Screen Sharing';
    }
    if (detailEl) detailEl.textContent = `You are accessing DeepStudy over HTTP (${window.location.origin}). Please switch to secure HTTPS port 3443 for screen capture.`;
    if (rawEl) rawEl.textContent = `HTTPS Address: https://${window.location.hostname}:3443/`;
    if (btnNewTab) {
      btnNewTab.href = `https://${window.location.hostname}:3443${window.location.pathname}${window.location.search}${window.location.hash}`;
      btnNewTab.target = '_self';
      btnNewTab.className = 'px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shrink-0';
      btnNewTab.innerHTML = '<i data-lucide="shield-check" class="w-3.5 h-3.5"></i><span>Switch to HTTPS (Port 3443)</span>';
      btnNewTab.classList.remove('hidden');
    }
    refreshIcons();
  }
}

window.switchCompanionSubTab = function (subTab) {
  state.activeCompanionSubTab = subTab;
  ['timeline', 'recall', 'analytics', 'coach', 'rewards'].forEach((t) => {
    const cap = t.charAt(0).toUpperCase() + t.slice(1);
    const btn = document.getElementById(`subTabBtn${cap}`);
    const panel = document.getElementById(`panelCompanion${cap}`);
    if (t === subTab) {
      panel?.classList.remove('hidden');
      if (btn) btn.className = 'px-4 py-2 rounded-xl transition bg-indigo-600 text-white flex items-center gap-2 shrink-0';
    } else {
      panel?.classList.add('hidden');
      if (btn) btn.className = 'px-4 py-2 rounded-xl transition text-slate-400 hover:text-white hover:bg-slate-800/70 flex items-center gap-2 shrink-0';
    }
  });
  renderCompanionSubPanels();
  refreshIcons();
};

function renderCompanionSubPanels() {
  const subTab = state.activeCompanionSubTab || 'timeline';
  if (subTab === 'timeline') renderCompanionTimeline();
  else if (subTab === 'recall') renderKnowledgeMatrix();
  else if (subTab === 'analytics') renderCompanionAnalytics();
  else if (subTab === 'coach') renderCompanionCoach();
  else if (subTab === 'rewards') renderCompanionRewards();
}

function renderCompanionTimeline() {
  const liveList = document.getElementById('companionLiveTimelineList');
  const pastList = document.getElementById('companionPastSessionsList');
  const pastCount = document.getElementById('companionPastSessionCount');

  if (liveList) {
    const timeline = state.studyCompanion.currentSession?.timeline || [];
    liveList.innerHTML = timeline.length === 0
      ? '<div class="text-xs text-slate-500 italic py-4 text-center">No activities recorded yet. Click "Start Screen Sharing" above to track reading, problem solving, or lectures!</div>'
      : timeline.slice(0, 15).map((item) => {
          const isDistraction = item.activity_type === 'DISTRACTION' || item.is_study_related === false;
          const badgeClass = isDistraction ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
          return `
            <div class="flex items-start justify-between gap-3 pt-2 text-xs">
              <div class="space-y-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-mono text-slate-400 text-[11px]">${escapeHtml(item.timestamp)}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${badgeClass}">${escapeHtml(item.activity_type.replace(/_/g, ' '))}</span>
                  <span class="font-semibold text-white">${escapeHtml(item.subject || 'Study')}</span>
                  <span class="text-cyan-400 font-mono text-[11px]">${item.topic ? `• ${escapeHtml(item.topic)}` : ''}</span>
                </div>
                <div class="text-slate-300 text-[11px] pl-1 border-l-2 border-slate-700">${escapeHtml((item.evidence && item.evidence[0]) || item.reason || 'Visual analysis')}</div>
              </div>
              <button onclick="window.openCorrectActivityModal('${escapeHtml(item.id)}')" class="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition shrink-0" title="Correct Classification">
                <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          `;
        }).join('');
  }

  if (pastList) {
    const sessions = state.studyCompanion.sessions || [];
    if (pastCount) pastCount.textContent = `${sessions.length} sessions recorded`;
    pastList.innerHTML = sessions.length === 0
      ? '<div class="text-xs text-slate-500 italic py-4 text-center">Completed AI study sessions will appear here.</div>'
      : sessions.slice(0, 10).map((s) => {
          const dateStr = new Date(s.startTime).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
          const effPct = Math.round((s.efficiencyRatio ?? 0) * 100);
          return `
            <div class="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-2.5">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-bold text-white text-xs">${escapeHtml(dateStr)}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">${formatDurationHuman(s.focusedSec)} Focused</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono ${effPct >= 80 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'} font-bold">${effPct}% Efficiency</span>
                </div>
                <button onclick="window.generateRecallQuizForRecentTopics()" class="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white text-[11px] font-semibold transition self-start sm:self-auto">
                  <i data-lucide="brain" class="w-3 h-3 text-cyan-300"></i><span>Test Recall</span>
                </button>
              </div>
              ${s.topics && s.topics.length > 0 ? `<div class="flex flex-wrap gap-1">${s.topics.map((t) => `<span class="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 font-mono text-[10px]">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
            </div>
          `;
        }).join('');
  }
  refreshIcons();
}

function renderKnowledgeMatrix() {
  const grid = document.getElementById('companionTopicsGrid');
  if (!grid) return;
  const topics = Object.values(state.studyCompanion.topics || {});
  const filter = state.selectedTopicFilter || 'ALL';

  document.querySelectorAll('.topic-filter-btn').forEach((btn) => {
    btn.className = btn.getAttribute('data-filter') === filter
      ? 'topic-filter-btn px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-medium'
      : 'topic-filter-btn px-2.5 py-1 rounded-lg text-slate-400 hover:text-white';
  });

  const filtered = filter === 'ALL' ? topics : topics.filter((t) => t.state === filter);
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="text-xs text-slate-500 italic py-6 text-center col-span-full">${filter === 'ALL' ? 'No topics observed yet. Start studying or run Active Recall!' : `No topics with state "${escapeHtml(filter)}".`}</div>`;
    return;
  }

  const stateStyles = {
    DISCOVERED: 'bg-slate-800 text-slate-300 border-slate-700',
    STUDIED: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    PRACTICED: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    RECALL_VERIFIED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-bold',
    NEEDS_REVISION: 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-bold',
  };

  grid.innerHTML = filtered.map((top) => `
    <div class="glass-panel p-4 rounded-xl border border-slate-800 space-y-3 flex flex-col justify-between">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-950/60 text-indigo-300 border border-indigo-500/30 font-semibold">${escapeHtml(top.subject || 'Study')}</span>
          <span class="px-2 py-0.5 rounded text-[10px] font-mono border ${stateStyles[top.state] || stateStyles.DISCOVERED}">${escapeHtml((top.state || 'DISCOVERED').replace(/_/g, ' '))}</span>
        </div>
        <h4 class="text-sm font-bold text-white">${escapeHtml(top.name)}</h4>
        <div class="text-xs text-slate-400">Total Study: <span class="font-mono text-cyan-300">${formatDurationHuman(top.studySeconds || 0)}</span></div>
      </div>
      <button onclick="window.startTopicRecallQuiz('${escapeHtml(top.name).replace(/'/g, "\\'")}')" class="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white text-xs font-semibold transition">
        <i data-lucide="check-check" class="w-3.5 h-3.5 text-cyan-300"></i><span>Verify Recall</span>
      </button>
    </div>
  `).join('');
  refreshIcons();
}

function renderCompanionAnalytics() {
  const sessions = state.studyCompanion.sessions || [];
  let activeNonVideoSec = 0, passiveVideoSec = 0, distractionSec = 0, interruptions = 0;

  sessions.forEach((s) => {
    const vidSec = s.educationalVideoSec || 0;
    passiveVideoSec += vidSec;
    activeNonVideoSec += Math.max(0, (s.focusedSec || 0) - vidSec);
    distractionSec += s.distractionSec || 0;
    interruptions += s.interruptions || 0;
  });

  Object.values(state.dailyLogs).forEach((d) => {
    (d.sessions || []).forEach((sess) => {
      if (['timer', 'pomodoro', 'manual', 'pdf_pages'].includes(sess.method)) {
        if (sess.studyMode === 'video') passiveVideoSec += sess.deltaSeconds || 0;
        else activeNonVideoSec += sess.deltaSeconds || 0;
      }
    });
  });

  const totalStudy = activeNonVideoSec + passiveVideoSec + distractionSec;
  const pct = (val) => (totalStudy > 0 ? Math.round((val / totalStudy) * 100) : 0);
  const setBar = (valId, barId, sec, p) => {
    const v = document.getElementById(valId), b = document.getElementById(barId);
    if (v) v.textContent = `${formatDurationHuman(sec)} (${p}%)`;
    if (b) b.style.width = `${p}%`;
  };
  setBar('analyticsActiveStudyVal', 'analyticsActiveBar', activeNonVideoSec, pct(activeNonVideoSec));
  setBar('analyticsPassiveStudyVal', 'analyticsPassiveBar', passiveVideoSec, pct(passiveVideoSec));
  setBar('analyticsDistractionVal', 'analyticsDistractionBar', distractionSec, pct(distractionSec));

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  const avgSec = sessions.length > 0 ? Math.round((activeNonVideoSec + passiveVideoSec) / sessions.length) : 0;
  setTxt('analyticsAvgFocusBlock', formatDurationHuman(avgSec));
  setTxt('analyticsTotalInterruptions', String(interruptions));
  setTxt('analyticsWeeklyTotal', formatDurationHuman(getPast7DaysData().reduce((acc, d) => acc + (d.totalSec || 0), 0)));
  setTxt('analyticsLifetimeFocusScore', `${totalStudy > 0 ? Math.round(((activeNonVideoSec + passiveVideoSec) / totalStudy) * 100) : 0}%`);

  const subjectsList = document.getElementById('analyticsSubjectsList');
  if (subjectsList) {
    const subjectMap = {};
    Object.values(state.studyCompanion.topics || {}).forEach((t) => {
      const sub = t.subject || 'General Study';
      if (!subjectMap[sub]) subjectMap[sub] = { name: sub, studySec: 0, topicCount: 0 };
      subjectMap[sub].studySec += t.studySeconds || 0;
      subjectMap[sub].topicCount++;
    });
    const entries = Object.values(subjectMap).sort((a, b) => b.studySec - a.studySec);
    subjectsList.innerHTML = entries.length === 0
      ? '<div class="text-xs text-slate-500 italic py-4 col-span-full text-center">No subjects analyzed yet.</div>'
      : entries.map((s) => `
          <div class="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1 text-xs">
            <div class="flex justify-between font-bold text-white"><span>${escapeHtml(s.name)}</span><span class="font-mono text-cyan-300">${formatDurationHuman(s.studySec)}</span></div>
            <div class="text-[11px] text-slate-400">${s.topicCount} mapped topic${s.topicCount !== 1 ? 's' : ''}</div>
          </div>
        `).join('');
  }
}

function renderCompanionCoach() {
  const container = document.getElementById('companionCoachInsightsList');
  if (!container) return;
  const sessions = state.studyCompanion.sessions || [];
  const needsRevision = Object.values(state.studyCompanion.topics || {}).filter((t) => t.state === 'NEEDS_REVISION');
  const streak = calculateStreakDays();

  const insights = [
    {
      title: 'Study Consistency & Momentum', icon: 'flame', color: 'from-amber-500/20 to-orange-500/10 border-amber-500/30 text-amber-300',
      text: streak >= 3 ? `Great dedication! You are on a ${streak}-day study streak.` : `Your study streak is at ${streak} ${streak === 1 ? 'day' : 'days'}. Log a focus or reading block today!`,
    },
    {
      title: 'Topic Verification & Recall Health', icon: 'brain', color: 'from-cyan-500/20 to-indigo-500/10 border-cyan-500/30 text-cyan-300',
      text: needsRevision.length > 0 ? `You have ${needsRevision.length} topic(s) marked "Needs Revision" (${needsRevision.map((t) => t.name).slice(0, 3).join(', ')}).` : 'All verified topics are up to date!',
    },
    {
      title: 'Distraction & Focus Hygiene', icon: 'shield', color: 'from-indigo-500/20 to-violet-500/10 border-indigo-500/30 text-indigo-300',
      text: sessions.some((s) => (s.distractionSec || 0) > 300) ? 'Recent sessions had distractions. Try Pomodoro (25/5) focus blocks with closed social tabs.' : 'Strong focus control! Minimal distractions observed.',
    },
  ];

  container.innerHTML = insights.map((ins) => `
    <div class="p-4 rounded-xl bg-gradient-to-r ${ins.color} border space-y-1.5">
      <div class="flex items-center gap-2 font-bold text-xs sm:text-sm"><i data-lucide="${ins.icon}" class="w-4 h-4"></i><span>${escapeHtml(ins.title)}</span></div>
      <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(ins.text)}</p>
    </div>
  `).join('');
  refreshIcons();
}

window.refreshCoachInsights = function () { renderCompanionCoach(); showToast('Coach insights refreshed.', 'info'); };

function renderCompanionRewards() {
  const gam = state.studyCompanion.gamification || DEFAULT_STUDY_COMPANION.gamification;
  const xp = gam.xp || 0;
  const level = gam.level || 1;
  const prevXp = Math.pow(level - 1, 2) * 50;
  const nextXp = Math.pow(level, 2) * 50;
  const pct = Math.min(100, Math.round((Math.max(0, xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100));

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('gamifyLevelTitle', `Level ${level}: ${getCompanionLevelTitle(level)}`);
  setTxt('gamifyLevelNumber', String(level));
  setTxt('gamifyCurrentXpLabel', `${xp} XP`);
  setTxt('gamifyNextLevelLabel', `Next Level: ${nextXp} XP`);
  const barEl = document.getElementById('gamifyLevelProgressBar');
  if (barEl) barEl.style.width = `${pct}%`;
  setTxt('gamifyDailyXpText', `${gam.dailyXpEarned || 0} / ${gam.dailyXpCap || 500} XP`);
  setTxt('shopBalanceXpText', `${xp} XP`);

  const chList = document.getElementById('companionChallengesList');
  if (chList) {
    chList.innerHTML = (gam.challenges || []).map((ch) => `
      <div class="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between text-xs">
        <div class="flex items-center gap-2.5"><i data-lucide="${ch.completed ? 'check-circle' : 'circle'}" class="w-4 h-4 ${ch.completed ? 'text-emerald-400' : 'text-slate-600'} shrink-0"></i><span class="font-bold ${ch.completed ? 'text-slate-400 line-through' : 'text-white'}">${escapeHtml(ch.title)}</span></div>
        <span class="px-2.5 py-0.5 rounded font-mono font-bold text-[11px] ${ch.completed ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-300'}">+${ch.xp} XP</span>
      </div>
    `).join('');
  }

  const badgesGrid = document.getElementById('companionBadgesGrid');
  if (badgesGrid) {
    const unlocked = gam.badges || [];
    setTxt('companionBadgesUnlockedCount', `${unlocked.length} Unlocked`);
    const ALL_BADGES = [
      { id: 'b_first_session', title: 'First Focus', desc: '1st study session', icon: 'zap' },
      { id: 'b_deep_focus', title: 'Laser Focus', desc: '85%+ focus efficiency', icon: 'flame' },
      { id: 'b_recall_ace', title: 'Recall Master', desc: 'Active Recall verified', icon: 'brain' },
      { id: 'b_streak_3', title: 'Consistent', desc: '3-day streak', icon: 'calendar' },
      { id: 'b_cartographer', title: 'Knowledge Map', desc: '5+ topics mapped', icon: 'map' },
      { id: 'b_reward_claimed', title: 'Well Deserved', desc: '1st reward claimed', icon: 'gift' },
      { id: 'b_ten_hours', title: '10-Hour Club', desc: '10 hours logged', icon: 'clock' },
    ];
    badgesGrid.innerHTML = ALL_BADGES.map((b) => {
      const ok = unlocked.some((u) => u.id === b.id);
      return `
        <div class="p-3 rounded-xl border text-center space-y-1.5 transition ${ok ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-slate-900/40 border-slate-800 text-slate-600 opacity-60'}">
          <div class="w-8 h-8 rounded-lg ${ok ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-800 text-slate-500'} flex items-center justify-center mx-auto"><i data-lucide="${b.icon}" class="w-4 h-4"></i></div>
          <div class="text-[11px] font-bold text-white truncate">${escapeHtml(b.title)}</div>
          <div class="text-[9px] text-slate-400 leading-tight">${escapeHtml(b.desc)}</div>
        </div>
      `;
    }).join('');
  }

  const shopGrid = document.getElementById('companionRewardsGrid');
  if (shopGrid) {
    shopGrid.innerHTML = (state.studyCompanion.rewards || []).map((r) => {
      const canAfford = xp >= r.costXp;
      return `
        <div class="glass-panel p-4 rounded-xl border border-slate-800 flex flex-col justify-between space-y-3">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between"><span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">${escapeHtml(r.category || 'Treat')}</span><span class="font-mono text-xs font-black text-amber-300">${r.costXp} XP</span></div>
            <h4 class="text-sm font-bold text-white">${escapeHtml(r.name)}</h4>
            <p class="text-xs text-slate-400">${escapeHtml(r.description || '')}</p>
          </div>
          <div class="flex items-center gap-2 pt-2 border-t border-slate-800/80">
            <button onclick="window.redeemRewardItem('${escapeHtml(r.id)}')" ${!canAfford ? 'disabled' : ''} class="flex-1 py-1.5 rounded-lg text-xs font-bold transition ${canAfford ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md' : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'}">Redeem (${r.costXp} XP)</button>
            <button onclick="window.openAddRewardModal('${escapeHtml(r.id)}')" class="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"><i data-lucide="edit-2" class="w-3.5 h-3.5"></i></button>
            <button onclick="window.deleteRewardItem('${escapeHtml(r.id)}')" class="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 transition"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
          </div>
        </div>
      `;
    }).join('');
  }

  const redList = document.getElementById('companionRedemptionsList');
  if (redList) {
    const redemptions = state.studyCompanion.redemptions || [];
    redList.innerHTML = redemptions.length === 0
      ? '<span class="italic text-slate-500">No rewards redeemed yet.</span>'
      : redemptions.slice(0, 5).map((red) => `<div class="flex items-center justify-between text-xs py-1"><span class="text-slate-200">Claimed <strong>${escapeHtml(red.name)}</strong> (-${red.costXp} XP)</span><span class="font-mono text-slate-400 text-[11px]">${new Date(red.redeemedAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div>`).join('');
  }
  refreshIcons();
}

window.openCorrectActivityModal = function (timelineItemId = null) {
  document.getElementById('correctItemId').value = timelineItemId || '';
  const item = timelineItemId ? (state.studyCompanion.currentSession?.timeline || []).find((x) => x.id === timelineItemId) : state.aiMonitor.lastResult;
  document.getElementById('correctActivitySelect').value = item?.activity_type || 'READING';
  document.getElementById('correctSubjectInput').value = item?.subject || 'General Study';
  document.getElementById('correctTopicInput').value = item?.topic || 'Active Session';
  window.openModal('modalCorrectActivity');
};

window.saveActivityCorrection = function (event) {
  if (event) event.preventDefault();
  const id = document.getElementById('correctItemId')?.value;
  const newType = document.getElementById('correctActivitySelect')?.value || 'FOCUSED_STUDY';
  const newSubject = document.getElementById('correctSubjectInput')?.value.trim() || 'General Study';
  const newTopic = document.getElementById('correctTopicInput')?.value.trim() || 'Active Session';

  if (id) {
    const item = (state.studyCompanion.currentSession?.timeline || []).find((x) => x.id === id);
    if (item) Object.assign(item, { activity_type: newType, subject: newSubject, topic: newTopic, reason: 'Corrected by student' });
  } else if (state.aiMonitor.lastResult) {
    Object.assign(state.aiMonitor.lastResult, { activity_type: newType, subject: newSubject, topic: newTopic, reason: 'Corrected by student' });
    updateAiLiveClassificationUI(state.aiMonitor.lastResult);
  }

  const topicKey = newTopic.toLowerCase().trim();
  if (topicKey && !state.studyCompanion.topics[topicKey]) {
    state.studyCompanion.topics[topicKey] = {
      id: 'top_' + Date.now(), name: newTopic, subject: newSubject, state: 'STUDIED',
      studySeconds: 30, firstObserved: new Date().toISOString(), lastStudied: new Date().toISOString(),
    };
  }
  saveState();
  window.closeModal('modalCorrectActivity');
  renderCompanionTimeline();
  showToast('Activity classification corrected.', 'success');
};
