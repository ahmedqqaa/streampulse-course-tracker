#pragma once

#include "core/Models.h"
#include <QNetworkAccessManager>
#include <QObject>
#include <QVector>

namespace deepstudy {

struct DayChartPoint {
  QString dateStr;
  QString label;
  double hours = 0.0;
  qint64 totalSec = 0;
  bool isToday = false;
};

class DataStore : public QObject {
  Q_OBJECT

public:
  explicit DataStore(QObject* parent = nullptr);

  AppState& state() { return m_state; }
  const AppState& state() const { return m_state; }

  void setCustomStorageDir(const QString& dirPath);
  QString localStateFilePath() const;
  QString credentialsFilePath() const;

  void loadLocal();
  void saveLocal() const;

  Course* activeCourse();
  const Course* activeCourse() const;
  Course* findCourse(const QString& courseId);

  void setLiveMonitorState(bool running, qint64 focusedSec, const QString& targetCourseId);
  qint64 todayStudySeconds() const;
  int calculateStreakDays() const;
  QVector<DayChartPoint> past7DaysData() const;

  void logStudySession(const QString& courseId, qint64 deltaSeconds, const QString& method,
                       const QString& studyMode, int pagesRead = 0, int newPage = -1,
                       const QString& notes = "");

  QStringList awardXp(int amount, const QString& reason);

  // Server Sync & Auth (compatible with DeepStudy Node server)
  void login(const QString& username, const QString& password);
  void registerAccount(const QString& displayName, const QString& username, const QString& password);
  void logout();
  void syncFromServer();
  void pushToServer();

  // Export / Import JSON backup
  bool exportBackup(const QString& filePath, QString& errMsg) const;
  bool importBackup(const QString& filePath, QString& errMsg);

  // Safe non-destructive merge utility (matching server/storage.js)
  static AppState mergeStatesSafely(const AppState& existing, const AppState& incoming);

signals:
  void dataChanged();
  void authChanged(bool loggedIn, const QString& message);
  void notificationRequested(const QString& message, const QString& level);

private:
  QString resolveSharedRepoUserFile() const;
  void saveCredentials() const;
  void loadCredentials();

  AppState m_state;
  QNetworkAccessManager m_net;
  QString m_customDir;
  bool m_liveRunning = false;
  qint64 m_liveFocusedSec = 0;
  QString m_liveCourseId;
};

} // namespace deepstudy
