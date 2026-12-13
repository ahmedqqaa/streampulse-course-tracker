#pragma once

#include "core/Models.h"
#include <QString>
#include <QStringList>

namespace deepstudy {

class GamificationEngine {
public:
  static QString levelTitle(int level);
  static int xpForLevel(int level);

  // Returns human-readable notifications (level-ups, unlocked badges, challenge clears)
  static QStringList awardXp(AppState& st, int amount, const QString& reason);
  static QStringList checkMilestonesAndChallenges(AppState& st, qint64 todayStudySec, int streakDays);
  static bool redeemReward(AppState& st, const QString& rewardId, QString& outMsg);
};

} // namespace deepstudy
