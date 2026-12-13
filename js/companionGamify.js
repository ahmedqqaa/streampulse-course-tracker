/**
 * DeepStudy Gamification Engine (XP, Levels, Badges, Weekly Challenges & Reward Shop)
 */

function getCompanionLevelTitle(lvl) {
  if (lvl <= 1) return 'Novice Scholar';
  if (lvl === 2) return 'Apprentice Learner';
  if (lvl === 3) return 'Focused Explorer';
  if (lvl === 4) return 'Knowledge Craftsman';
  if (lvl === 5) return 'Deep Work Practitioner';
  return 'Master of Focus';
}

function awardCompanionXp(amount, reason) {
  if (!state.studyCompanion.gamification) {
    state.studyCompanion.gamification = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION.gamification));
  }
  const gam = state.studyCompanion.gamification;
  const todayStr = getTodayDateString();
  if (gam.dailyXpDate !== todayStr) {
    gam.dailyXpEarned = 0;
    gam.dailyXpDate = todayStr;
  }

  const remaining = Math.max(0, (gam.dailyXpCap || 500) - (gam.dailyXpEarned || 0));
  const gain = Math.min(amount, remaining);

  if (gain > 0) {
    gam.xp = (gam.xp || 0) + gain;
    gam.dailyXpEarned = (gam.dailyXpEarned || 0) + gain;
    showToast(`+${gain} XP: ${reason}`, 'success');
  } else if (amount > 0) {
    showToast(`Daily XP Cap reached (${gam.dailyXpCap || 500} XP). Keep studying for mastery!`, 'info');
  }

  const oldLvl = gam.level || 1;
  const newLvl = Math.floor(Math.sqrt((gam.xp || 0) / 50)) + 1;
  if (newLvl > oldLvl) {
    gam.level = newLvl;
    showToast(`🎉 Level Up! You are now Level ${newLvl}: ${getCompanionLevelTitle(newLvl)}!`, 'success');
    if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 90, spread: 90, origin: { y: 0.5 } });
  }

  checkMilestoneBadges();
  checkWeeklyChallenges();
  saveState();
  if (typeof renderNavbar === 'function') renderNavbar();
  if (state.activeMainTab === 'companion' && state.activeCompanionSubTab === 'rewards' && typeof renderCompanionRewards === 'function') {
    renderCompanionRewards();
  }
}

function checkMilestoneBadges() {
  const gam = state.studyCompanion.gamification;
  const sessions = state.studyCompanion.sessions || [];
  const topics = Object.values(state.studyCompanion.topics || {});
  const streak = calculateStreakDays();
  const totalSec = Object.values(state.dailyLogs).reduce((acc, d) => acc + (d.totalSeconds || 0), 0);

  const BADGE_DEFS = [
    { id: 'b_first_session', title: 'First Focus', desc: 'Completed your first study session', icon: 'zap', check: () => sessions.length > 0 || totalSec > 0 },
    { id: 'b_deep_focus', title: 'Laser Focus', desc: 'Achieved 85%+ focus efficiency in a session', icon: 'flame', check: () => sessions.some((s) => (s.efficiencyRatio || 0) >= 0.85) },
    { id: 'b_recall_ace', title: 'Recall Master', desc: 'Verified topic understanding with Active Recall (70%+)', icon: 'brain', check: () => topics.some((t) => t.state === 'RECALL_VERIFIED') },
    { id: 'b_streak_3', title: 'Consistent Mind', desc: 'Maintained a 3-day study streak', icon: 'calendar', check: () => streak >= 3 },
    { id: 'b_cartographer', title: 'Knowledge Mapper', desc: 'Discovered 5+ academic topics', icon: 'map', check: () => topics.length >= 5 },
    { id: 'b_reward_claimed', title: 'Well Deserved', desc: 'Redeemed your first real-world reward', icon: 'gift', check: () => (state.studyCompanion.redemptions || []).length > 0 },
    { id: 'b_ten_hours', title: '10-Hour Club', desc: 'Logged 10 hours of focused study', icon: 'clock', check: () => totalSec >= 36000 },
  ];

  if (!Array.isArray(gam.badges)) gam.badges = [];
  BADGE_DEFS.forEach((b) => {
    if (!gam.badges.some((u) => u.id === b.id) && b.check()) {
      gam.badges.push({ id: b.id, title: b.title, desc: b.desc, icon: b.icon, unlockedAt: new Date().toISOString() });
      showToast(`🏆 Milestone Badge Unlocked: ${b.title}!`, 'success');
    }
  });
}

function checkWeeklyChallenges() {
  const gam = state.studyCompanion.gamification;
  const sessions = state.studyCompanion.sessions || [];
  const topics = Object.values(state.studyCompanion.topics || {});
  const todaySec = getTodayStudySeconds();
  if (!Array.isArray(gam.challenges)) {
    gam.challenges = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION.gamification.challenges));
  }

  gam.challenges.forEach((ch) => {
    if (ch.completed) return;
    let satisfied = false;
    if (ch.id === 'ch_first_session') satisfied = sessions.length > 0 || todaySec > 0;
    else if (ch.id === 'ch_focus_30') satisfied = todaySec >= 1800;
    else if (ch.id === 'ch_recall_verified') satisfied = topics.some((t) => t.state === 'RECALL_VERIFIED');
    else if (ch.id === 'ch_zero_distraction') satisfied = sessions.some((s) => (s.totalDurationSec || 0) >= 1500 && (s.efficiencyRatio || 0) >= 0.85);
    if (satisfied) {
      ch.completed = true;
      awardCompanionXp(ch.xp, `Completed challenge: ${ch.title}`);
    }
  });
}

window.openAddRewardModal = function (rewardId = null) {
  const r = rewardId ? (state.studyCompanion.rewards || []).find((x) => x.id === rewardId) : null;
  document.getElementById('rewardEditId').value = r?.id || '';
  document.getElementById('rewardInputName').value = r?.name || '';
  document.getElementById('rewardInputDesc').value = r?.description || '';
  document.getElementById('rewardInputCost').value = r?.costXp || 150;
  document.getElementById('rewardInputCategory').value = r?.category || 'Leisure';
  document.getElementById('modalRewardTitle').textContent = r ? 'Edit Reward' : 'Create Custom Reward';
  window.openModal('modalAddReward');
};

window.saveRewardItem = function (event) {
  if (event) event.preventDefault();
  const id = document.getElementById('rewardEditId')?.value;
  const name = document.getElementById('rewardInputName')?.value.trim();
  const desc = document.getElementById('rewardInputDesc')?.value.trim() || '';
  const cost = parseInt(document.getElementById('rewardInputCost')?.value || '100', 10);
  const cat = document.getElementById('rewardInputCategory')?.value || 'Leisure';
  if (!name) return;

  if (!Array.isArray(state.studyCompanion.rewards)) state.studyCompanion.rewards = [];
  if (id) {
    const r = state.studyCompanion.rewards.find((x) => x.id === id);
    if (r) Object.assign(r, { name, description: desc, costXp: cost, category: cat });
  } else {
    state.studyCompanion.rewards.push({ id: 'rew_' + Date.now(), name, description: desc, costXp: cost, category: cat, redeemedCount: 0 });
  }
  saveState();
  window.closeModal('modalAddReward');
  if (typeof renderCompanionRewards === 'function') renderCompanionRewards();
  showToast('Reward saved successfully!', 'success');
};

window.deleteRewardItem = function (rewardId) {
  if (!confirm('Delete this custom reward?')) return;
  state.studyCompanion.rewards = (state.studyCompanion.rewards || []).filter((r) => r.id !== rewardId);
  saveState();
  if (typeof renderCompanionRewards === 'function') renderCompanionRewards();
  showToast('Reward deleted.', 'info');
};

window.redeemRewardItem = function (rewardId) {
  const r = (state.studyCompanion.rewards || []).find((x) => x.id === rewardId);
  if (!r) return;
  const xp = state.studyCompanion.gamification?.xp || 0;
  if (xp < r.costXp) {
    showToast(`You need ${r.costXp} XP to redeem this reward (balance: ${xp} XP).`, 'warning');
    return;
  }
  state.studyCompanion.gamification.xp -= r.costXp;
  r.redeemedCount = (r.redeemedCount || 0) + 1;
  if (!Array.isArray(state.studyCompanion.redemptions)) state.studyCompanion.redemptions = [];
  state.studyCompanion.redemptions.unshift({ id: 'red_' + Date.now(), rewardId: r.id, name: r.name, costXp: r.costXp, redeemedAt: new Date().toISOString() });
  checkMilestoneBadges();
  saveState();
  if (typeof renderNavbar === 'function') renderNavbar();
  if (typeof renderCompanionRewards === 'function') renderCompanionRewards();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 100, spread: 80, origin: { y: 0.5 } });
  showToast(`🎉 Claimed reward: "${r.name}"!`, 'success');
};
