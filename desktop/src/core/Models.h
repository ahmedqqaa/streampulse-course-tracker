#pragma once

#include <QJsonArray>
#include <QJsonObject>
#include <QList>
#include <QMap>
#include <QSet>
#include <QString>
#include <QStringList>

namespace deepstudy {

enum class CourseType {
  Video,
  Pdf,
  General,
};

QString courseTypeToString(CourseType type);
CourseType courseTypeFromString(const QString& str);

struct StudyTask {
  QString id;
  QString title;
  QString timeStr;
  qint64 timestampSeconds = 0;
  int pageNumber = 0;
  bool completed = false;
  QString completedAt;

  QJsonObject toJson() const;
  static StudyTask fromJson(const QJsonObject& obj);
};

struct Course {
  QString id;
  CourseType type = CourseType::Video;
  QString title;
  QString platform = "YouTube";
  qint64 totalDurationSeconds = 0;
  qint64 currentProgressSeconds = 0;
  int totalPages = 0;
  int currentPage = 0;
  QString notes;
  QString lastUpdated;
  qint64 manualEditAt = 0;
  bool allowTaskEdit = false;
  QList<StudyTask> tasks;

  QJsonObject toJson() const;
  static Course fromJson(const QJsonObject& obj);
};

struct CourseMeta {
  CourseType type = CourseType::Video;
  QString badgeText;
  QString durationBadgeText;
  QString progressLabelCurrent;
  QString progressLabelTotal;
  QString progressLabelRemaining;
  QString currentFormatted;
  QString totalFormatted;
  QString remainingFormatted;
  QString barStartLabel;
  QString barCurrentLabel;
  QString barTotalLabel;
  int percent = 0;
  qint64 current = 0;
  qint64 total = 1;
  qint64 remaining = 0;
  int tasksCompleted = 0;
  int tasksTotal = 0;
};

struct StudySessionLog {
  QString id;
  QString courseId;
  QString courseTitle;
  QString courseType;
  qint64 deltaSeconds = 0;
  int pagesRead = 0;
  QString studyMode = "general";
  QString timestamp;
  QString method = "manual";
  QString notes;

  QJsonObject toJson() const;
  static StudySessionLog fromJson(const QJsonObject& obj);
};

struct DailyLog {
  QString date;
  qint64 totalSeconds = 0;
  QList<StudySessionLog> sessions;

  void recalculate();
  QJsonObject toJson() const;
  static DailyLog fromJson(const QJsonObject& obj);
};

struct ActivityObservation {
  QString id;
  QString timestamp;
  QString activityType = "UNKNOWN";
  QString subject;
  QString topic;
  bool isStudyRelated = false;
  QString engagement = "UNKNOWN";
  double confidence = 0.5;
  int pageNumber = 0;
  int totalPages = 0;
  QStringList evidence;
  QString reason;

  QJsonObject toJson() const;
  static ActivityObservation fromJson(const QJsonObject& obj);
};

struct CompanionSessionRecord {
  QString id;
  bool isActive = false;
  qint64 startTimeMs = 0;
  qint64 endTimeMs = 0;
  qint64 totalDurationSec = 0;
  qint64 focusedSec = 0;
  qint64 educationalVideoSec = 0;
  qint64 problemSolvingSec = 0;
  qint64 noteTakingSec = 0;
  qint64 readingSec = 0;
  qint64 distractionSec = 0;
  qint64 breakSec = 0;
  qint64 unknownSec = 0;
  QStringList subjects;
  QStringList topics;
  double efficiencyRatio = 0.0;
  QList<ActivityObservation> timeline;

  QJsonObject toJson() const;
  static CompanionSessionRecord fromJson(const QJsonObject& obj);
};

struct TrackedTopic {
  QString id;
  QString name;
  QString subject;
  QString state = "STUDIED";
  qint64 studySeconds = 0;
  QString firstObserved;
  QString lastStudied;

  QJsonObject toJson() const;
  static TrackedTopic fromJson(const QJsonObject& obj);
};

struct GamificationBadge {
  QString id;
  QString title;
  QString desc;
  QString unlockedAt;

  QJsonObject toJson() const;
  static GamificationBadge fromJson(const QJsonObject& obj);
};

struct WeeklyChallenge {
  QString id;
  QString title;
  int xp = 50;
  bool completed = false;

  QJsonObject toJson() const;
  static WeeklyChallenge fromJson(const QJsonObject& obj);
};

struct GamificationState {
  int xp = 0;
  int level = 1;
  int dailyXpEarned = 0;
  QString dailyXpDate;
  int dailyXpCap = 500;
  QList<GamificationBadge> badges;
  QList<WeeklyChallenge> challenges;

  QJsonObject toJson() const;
  static GamificationState fromJson(const QJsonObject& obj);
};

struct RewardItem {
  QString id;
  QString name;
  QString description;
  int costXp = 100;
  QString category = "Leisure";
  int redeemedCount = 0;

  QJsonObject toJson() const;
  static RewardItem fromJson(const QJsonObject& obj);
};

struct RedemptionRecord {
  QString id;
  QString rewardId;
  QString name;
  int costXp = 0;
  QString redeemedAt;

  QJsonObject toJson() const;
  static RedemptionRecord fromJson(const QJsonObject& obj);
};

struct MemeClip {
  QString id;
  QString name;
  QString fileName;
  QString localPath;
  QString kind = "video"; // "video" | "image" | "audio"
  bool isCustom = false;
};

struct MemeFocusConfig {
  bool enabled = true;
  bool chaosMode = false;
  int chaosCount = 3;
  double gracePeriodSec = 3.0;
  bool soundEnabled = true;
  bool triggerOnAiDistraction = true;
  bool triggerOnInactive = true;
  bool triggerOnFocusLost = false;
  QSet<QString> disabledClipIds;

  QJsonObject toJson() const;
  static MemeFocusConfig fromJson(const QJsonObject& obj);
};

struct AppSettings {
  double dailyGoalHours = 2.5;
  QString ollamaUrl = "http://127.0.0.1:11434";
  QString visionModel = "qwen3.5:0.8b";
  QString serverUrl = "http://localhost:3000";
  QString geminiApiKey;
  bool soundEffects = true;
  MemeFocusConfig memeFocus;

  QJsonObject toJson() const;
  static AppSettings fromJson(const QJsonObject& obj);
};

struct AppState {
  QString username;
  QString displayName;
  QString authToken;
  QString activeCourseId;
  QList<Course> courses;
  QMap<QString, DailyLog> dailyLogs;
  AppSettings settings;

  QList<CompanionSessionRecord> companionSessions;
  QMap<QString, TrackedTopic> trackedTopics;
  GamificationState gamification;
  QList<RewardItem> rewards;
  QList<RedemptionRecord> redemptions;

  QJsonObject toJson() const;
  static AppState fromJson(const QJsonObject& obj);
  static AppState createCleanDefault(const QString& ownerName = "Learner");
};

} // namespace deepstudy
