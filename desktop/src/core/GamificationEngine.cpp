#include "core/GamificationEngine.h"

#include "core/FormatUtils.h"
#include <QDateTime>
#include <cmath>

namespace deepstudy {

QString GamificationEngine::levelTitle(int level) {
  if (level <= 1) return "Novice Scholar";
  if (level == 2) return "Apprentice Learner";
  if (level == 3) return "Focused Explorer";
  if (level == 4) return "Knowledge Craftsman";
  if (level == 5) return "Deep Work Practitioner";
  return "Master of Focus";
}

int GamificationEngine::xpForLevel(int level) {
  const int l = qMax(1, level);
  return l * l * 50;
}

QStringList GamificationEngine::awardXp(AppState& st, int amount, const QString& reason) {
  QStringList events;
  auto& gam = st.gamification;
  const QString today = getTodayDateString();
  if (gam.dailyXpDate != today) {
    gam.dailyXpDate = today;
    gam.dailyXpEarned = 0;
  }

  const int remaining = qMax(0, gam.dailyXpCap - gam.dailyXpEarned);
  const int gain = qMin(amount, remaining);
  if (gain > 0) {
    gam.xp += gain;
    gam.dailyXpEarned += gain;
    events.append(QString("+%1 XP: %2").arg(gain).arg(reason));
  } else if (amount > 0) {
    events.append(QString("Daily XP cap reached (%1 XP).").arg(gam.dailyXpCap));
  }

  const int newLvl = static_cast<int>(std::floor(std::sqrt(static_cast<double>(gam.xp) / 50.0))) + 1;
  if (newLvl > gam.level) {
    gam.level = newLvl;
    events.append(QString("Level Up! Level %1: %2").arg(newLvl).arg(levelTitle(newLvl)));
  }
  return events;
}

QStringList GamificationEngine::checkMilestonesAndChallenges(AppState& st, qint64 todayStudySec, int streakDays) {
  QStringList events;
  auto& gam = st.gamification;
  qint64 totalSec = 0;
  for (auto it = st.dailyLogs.constBegin(); it != st.dailyLogs.constEnd(); ++it) {
    totalSec += it.value().totalSeconds;
  }

  bool anyLaser = false, any25Clean = false;
  for (const auto& s : st.companionSessions) {
    if (s.efficiencyRatio >= 0.85) anyLaser = true;
    if (s.totalDurationSec >= 1500 && s.efficiencyRatio >= 0.85) any25Clean = true;
  }
  bool anyRecall = false;
  for (auto it = st.trackedTopics.constBegin(); it != st.trackedTopics.constEnd(); ++it) {
    if (it.value().state == "RECALL_VERIFIED") { anyRecall = true; break; }
  }

  struct BadgeDef { QString id; QString title; QString desc; bool ok; };
  const QList<BadgeDef> defs = {
      {"b_first_session", "First Focus", "Completed your first study session", !st.companionSessions.isEmpty() || totalSec > 0},
      {"b_deep_focus", "Laser Focus", "Achieved 85%+ focus efficiency in a session", anyLaser},
      {"b_recall_ace", "Recall Master", "Verified understanding with Active Recall", anyRecall},
      {"b_streak_3", "Consistent Mind", "Maintained a 3-day study streak", streakDays >= 3},
      {"b_cartographer", "Knowledge Mapper", "Discovered 5+ academic topics", st.trackedTopics.size() >= 5},
      {"b_reward_claimed", "Well Deserved", "Redeemed your first real-world reward", !st.redemptions.isEmpty()},
      {"b_ten_hours", "10-Hour Club", "Logged 10 hours of focused study", totalSec >= 36000},
  };

  const QString nowIso = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
  for (const auto& b : defs) {
    if (!b.ok) continue;
    bool exists = false;
    for (const auto& cur : gam.badges) {
      if (cur.id == b.id) { exists = true; break; }
    }
    if (!exists) {
      gam.badges.append({b.id, b.title, b.desc, nowIso});
      events.append(QString("Badge Unlocked: %1").arg(b.title));
    }
  }

  for (auto& ch : gam.challenges) {
    if (ch.completed) continue;
    bool satisfied = false;
    if (ch.id == "ch_first_session") satisfied = !st.companionSessions.isEmpty() || todayStudySec > 0;
    else if (ch.id == "ch_focus_30") satisfied = todayStudySec >= 1800;
    else if (ch.id == "ch_recall_verified") satisfied = anyRecall;
    else if (ch.id == "ch_zero_distraction") satisfied = any25Clean;
    if (satisfied) {
      ch.completed = true;
      events.append(awardXp(st, ch.xp, "Challenge: " + ch.title));
    }
  }
  return events;
}

bool GamificationEngine::redeemReward(AppState& st, const QString& rewardId, QString& outMsg) {
  for (auto& r : st.rewards) {
    if (r.id != rewardId) continue;
    if (st.gamification.xp < r.costXp) {
      outMsg = QString("Need %1 XP to redeem \"%2\" (you have %3 XP).").arg(r.costXp).arg(r.name).arg(st.gamification.xp);
      return false;
    }
    st.gamification.xp -= r.costXp;
    r.redeemedCount++;
    st.redemptions.prepend({
        QString("red_%1").arg(QDateTime::currentDateTimeUtc().toMSecsSinceEpoch()),
        r.id,
        r.name,
        r.costXp,
        QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs),
    });
    outMsg = QString("Claimed reward: \"%1\" (-%2 XP)!").arg(r.name).arg(r.costXp);
    return true;
  }
  outMsg = "Reward not found.";
  return false;
}

} // namespace deepstudy
