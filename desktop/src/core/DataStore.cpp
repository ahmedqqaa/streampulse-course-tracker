#include "core/DataStore.h"

#include "core/FormatUtils.h"
#include "core/GamificationEngine.h"
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QStandardPaths>
#include <QUuid>
#include <algorithm>

namespace deepstudy {

DataStore::DataStore(QObject* parent) : QObject(parent) {
  m_state = AppState::createCleanDefault();
}

void DataStore::setCustomStorageDir(const QString& dirPath) {
  m_customDir = dirPath;
}

QString DataStore::localStateFilePath() const {
  if (!m_customDir.isEmpty()) {
    QDir().mkpath(m_customDir);
    return QDir(m_customDir).filePath("state.json");
  }
  const QString repoFile = resolveSharedRepoUserFile();
  if (!repoFile.isEmpty()) return repoFile;

  const QString appDir = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
  QDir().mkpath(appDir);
  return QDir(appDir).filePath("deepstudy_state.json");
}

QString DataStore::credentialsFilePath() const {
  const QString base = !m_customDir.isEmpty()
      ? m_customDir
      : QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
  QDir().mkpath(base);
  return QDir(base).filePath("deepstudy_auth.json");
}

QString DataStore::resolveSharedRepoUserFile() const {
  QString user = m_state.username.trimmed().toLower();
  if (user.isEmpty()) user = qEnvironmentVariable("DEEPSTUDY_USER").trimmed().toLower();

  QStringList roots = {QDir::currentPath()};
#ifdef DEEPSTUDY_REPO_ROOT
  roots.prepend(QString(DEEPSTUDY_REPO_ROOT));
#endif

  for (const QString& root : roots) {
    const QDir usersDir(QDir(root).filePath("data/users"));
    if (!usersDir.exists()) continue;
    if (!user.isEmpty()) {
      const QString candidate = usersDir.filePath(QString("%1.json").arg(user));
      if (QFileInfo::exists(candidate)) return candidate;
    } else {
      const auto entries = usersDir.entryInfoList({"*.json"}, QDir::Files, QDir::Name);
      for (const QFileInfo& fi : entries) {
        if (!fi.isSymLink()) return fi.absoluteFilePath();
      }
    }
  }
  return QString();
}

void DataStore::saveCredentials() const {
  QFile f(credentialsFilePath());
  if (!f.open(QIODevice::WriteOnly)) return;
  QJsonObject o{
      {"username", m_state.username},
      {"displayName", m_state.displayName},
      {"authToken", m_state.authToken},
      {"serverUrl", m_state.settings.serverUrl},
      {"ollamaUrl", m_state.settings.ollamaUrl},
  };
  f.write(QJsonDocument(o).toJson(QJsonDocument::Indented));
}

void DataStore::loadCredentials() {
  QFile f(credentialsFilePath());
  if (!f.open(QIODevice::ReadOnly)) return;
  const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
  m_state.username = o.value("username").toString();
  m_state.displayName = o.value("displayName").toString();
  m_state.authToken = o.value("authToken").toString();
}

void DataStore::loadLocal() {
  if (m_customDir.isEmpty()) loadCredentials();

  const QString path = localStateFilePath();
  QFile f(path);
  if (f.open(QIODevice::ReadOnly)) {
    const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
    if (doc.isObject()) {
      const QString savedUser = m_state.username;
      const QString savedName = m_state.displayName;
      const QString savedToken = m_state.authToken;
      m_state = AppState::fromJson(doc.object());
      if (!savedUser.isEmpty()) {
        m_state.username = savedUser;
        m_state.displayName = savedName;
        m_state.authToken = savedToken;
      } else {
        const QString baseUser = QFileInfo(path).completeBaseName();
        if (!baseUser.isEmpty() && baseUser != "deepstudy_state" && baseUser != "state") {
          m_state.username = baseUser;
          if (m_state.displayName.isEmpty()) m_state.displayName = baseUser;
        }
      }
    }
  } else {
    m_state = AppState::createCleanDefault();
  }
  emit dataChanged();
}

void DataStore::saveLocal() const {
  QFile f(localStateFilePath());
  if (!f.open(QIODevice::WriteOnly)) return;
  f.write(QJsonDocument(m_state.toJson()).toJson(QJsonDocument::Indented));
}

Course* DataStore::activeCourse() {
  return findCourse(m_state.activeCourseId);
}

const Course* DataStore::activeCourse() const {
  for (const auto& c : m_state.courses) {
    if (c.id == m_state.activeCourseId) return &c;
  }
  return m_state.courses.isEmpty() ? nullptr : &m_state.courses.first();
}

Course* DataStore::findCourse(const QString& courseId) {
  for (auto& c : m_state.courses) {
    if (c.id == courseId) return &c;
  }
  return m_state.courses.isEmpty() ? nullptr : &m_state.courses.first();
}

void DataStore::setLiveMonitorState(bool running, qint64 focusedSec, const QString& targetCourseId) {
  m_liveRunning = running;
  m_liveFocusedSec = running ? focusedSec : 0;
  m_liveCourseId = running ? targetCourseId : QString();
}

qint64 DataStore::todayStudySeconds() const {
  const QString today = getTodayDateString();
  const qint64 stored = m_state.dailyLogs.contains(today) ? m_state.dailyLogs.value(today).totalSeconds : 0;
  return stored + (m_liveRunning ? m_liveFocusedSec : 0);
}

int DataStore::calculateStreakDays() const {
  int streak = 0;
  const qint64 todaySec = todayStudySeconds();
  QDate check = QDate::currentDate();
  if (todaySec == 0) check = check.addDays(-1);

  while (true) {
    const QString ds = check.toString("yyyy-MM-dd");
    const qint64 sec = (ds == getTodayDateString()) ? todaySec
        : (m_state.dailyLogs.contains(ds) ? m_state.dailyLogs.value(ds).totalSeconds : 0);
    if (sec > 0) {
      streak++;
      check = check.addDays(-1);
    } else {
      break;
    }
  }
  return streak;
}

QVector<DayChartPoint> DataStore::past7DaysData() const {
  QVector<DayChartPoint> out;
  const QDate today = QDate::currentDate();
  const QString todayStr = today.toString("yyyy-MM-dd");

  for (int i = 6; i >= 0; --i) {
    const QDate d = today.addDays(-i);
    const QString ds = d.toString("yyyy-MM-dd");
    const qint64 sec = (ds == todayStr) ? todayStudySeconds()
        : (m_state.dailyLogs.contains(ds) ? m_state.dailyLogs.value(ds).totalSeconds : 0);
    out.append({ds, i == 0 ? "Today" : d.toString("ddd"), static_cast<double>(sec) / 3600.0, sec, i == 0});
  }
  return out;
}

void DataStore::logStudySession(const QString& courseId, qint64 deltaSeconds, const QString& method,
                                const QString& studyMode, int pagesRead, int newPage, const QString& notes) {
  Course* course = findCourse(courseId);
  const qint64 sec = qMax<qint64>(0, deltaSeconds);
  const QString todayStr = getTodayDateString();
  const QString nowIso = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);

  if (!m_state.dailyLogs.contains(todayStr)) {
    DailyLog dl;
    dl.date = todayStr;
    m_state.dailyLogs.insert(todayStr, dl);
  }

  if (course) {
    if (course->type == CourseType::Pdf) {
      if (newPage >= 0) {
        course->currentPage = qBound(0, newPage, qMax(newPage, course->totalPages));
      } else if (pagesRead > 0) {
        course->currentPage = qMin(qMax(1, course->totalPages), course->currentPage + pagesRead);
      }
      if (sec > 0) course->currentProgressSeconds += sec;

      for (auto& t : course->tasks) {
        if (t.pageNumber > 0 && t.pageNumber <= course->currentPage && !t.completed) {
          t.completed = true;
          t.completedAt = nowIso;
        }
      }
    } else if (course->type == CourseType::General && sec > 0) {
      course->currentProgressSeconds += sec;
    }
    course->lastUpdated = nowIso;
  }

  if (sec > 0 || pagesRead > 0) {
    StudySessionLog log;
    log.id = QString("sess_%1_%2").arg(QDateTime::currentMSecsSinceEpoch()).arg(QUuid::createUuid().toString(QUuid::Id128).left(4));
    log.courseId = course ? course->id : QString();
    log.courseTitle = course ? course->title : "General Study";
    log.courseType = course ? courseTypeToString(course->type) : "general";
    log.deltaSeconds = sec;
    log.pagesRead = qMax(0, pagesRead);
    log.studyMode = studyMode;
    log.timestamp = nowIso;
    log.method = method;
    log.notes = notes.isEmpty()
        ? QString("%1%2").arg(sec > 0 ? formatDurationHuman(sec) : "").arg(pagesRead > 0 ? QString(" • +%1 pages").arg(pagesRead) : "")
        : notes;

    auto& dl = m_state.dailyLogs[todayStr];
    dl.sessions.prepend(log);
    dl.recalculate();
  }

  GamificationEngine::checkMilestonesAndChallenges(m_state, todayStudySeconds(), calculateStreakDays());
  saveLocal();
  pushToServer();
  emit dataChanged();
}

QStringList DataStore::awardXp(int amount, const QString& reason) {
  QStringList ev = GamificationEngine::awardXp(m_state, amount, reason);
  ev.append(GamificationEngine::checkMilestonesAndChallenges(m_state, todayStudySeconds(), calculateStreakDays()));
  saveLocal();
  emit dataChanged();
  return ev;
}

AppState DataStore::mergeStatesSafely(const AppState& existing, const AppState& incoming) {
  if (existing.courses.isEmpty()) return incoming;
  if (incoming.courses.isEmpty()) return existing;

  AppState merged = incoming;
  const QString todayStr = getTodayDateString();

  for (auto it = existing.dailyLogs.constBegin(); it != existing.dailyLogs.constEnd(); ++it) {
    const QString& day = it.key();
    const DailyLog& exLog = it.value();
    if (!merged.dailyLogs.contains(day)) {
      merged.dailyLogs.insert(day, exLog);
    } else {
      QMap<QString, StudySessionLog> sessMap;
      const auto& inSess = merged.dailyLogs[day].sessions;
      if (day < todayStr) {
        for (const auto& s : inSess) if (!s.id.isEmpty()) sessMap[s.id] = s;
        for (const auto& s : exLog.sessions) if (!s.id.isEmpty()) sessMap[s.id] = s;
      } else {
        for (const auto& s : exLog.sessions) if (!s.id.isEmpty()) sessMap[s.id] = s;
        for (const auto& s : inSess) if (!s.id.isEmpty()) sessMap[s.id] = s;
      }
      DailyLog combined;
      combined.date = day;
      combined.sessions = sessMap.values();
      std::sort(combined.sessions.begin(), combined.sessions.end(), [](const StudySessionLog& a, const StudySessionLog& b) {
        return a.timestamp > b.timestamp;
      });
      combined.recalculate();
      merged.dailyLogs[day] = combined;
    }
  }

  QMap<QString, Course> exMap;
  for (const auto& c : existing.courses) exMap.insert(c.id, c);

  for (auto& c : merged.courses) {
    if (!exMap.contains(c.id)) continue;
    const Course& ex = exMap.value(c.id);
    const bool explicitEdit = c.manualEditAt > 0 && c.manualEditAt > ex.manualEditAt;
    if (c.type == CourseType::Video) {
      if (c.totalDurationSeconds <= 1) c.totalDurationSeconds = ex.totalDurationSeconds;
      if (!explicitEdit) c.currentProgressSeconds = qMax(c.currentProgressSeconds, ex.currentProgressSeconds);
    } else if (c.type == CourseType::Pdf) {
      if (c.totalPages < 1) c.totalPages = qMax(1, ex.totalPages);
      if (!explicitEdit) c.currentPage = qMax(c.currentPage, ex.currentPage);
      c.currentProgressSeconds = qMax(c.currentProgressSeconds, ex.currentProgressSeconds);
    } else {
      if (!explicitEdit) c.currentProgressSeconds = qMax(c.currentProgressSeconds, ex.currentProgressSeconds);
    }
    if (c.tasks.isEmpty() && !c.allowTaskEdit && !ex.tasks.isEmpty()) c.tasks = ex.tasks;
  }

  if (merged.activeCourseId.isEmpty()) merged.activeCourseId = existing.activeCourseId;
  return merged;
}

void DataStore::login(const QString& username, const QString& password) {
  QNetworkRequest req(QUrl(m_state.settings.serverUrl + "/api/auth/login"));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  QNetworkReply* reply = m_net.post(req, QJsonDocument(QJsonObject{{"username", username}, {"password", password}}).toJson());
  connect(reply, &QNetworkReply::finished, this, [this, reply]() {
    reply->deleteLater();
    const QJsonObject res = QJsonDocument::fromJson(reply->readAll()).object();
    if (reply->error() != QNetworkReply::NoError || !res.value("success").toBool()) {
      emit authChanged(false, res.value("error").toString("Login failed (server unreachable or invalid credentials)"));
      return;
    }
    const QJsonObject u = res.value("user").toObject();
    if (res.contains("state")) {
      m_state = AppState::fromJson(res.value("state").toObject());
    }
    m_state.username = u.value("username").toString();
    m_state.displayName = u.value("displayName").toString();
    m_state.authToken = res.value("token").toString();
    saveCredentials();
    saveLocal();
    emit authChanged(true, QString("Signed in as @%1").arg(m_state.username));
    emit dataChanged();
  });
}

void DataStore::registerAccount(const QString& displayName, const QString& username, const QString& password) {
  QNetworkRequest req(QUrl(m_state.settings.serverUrl + "/api/auth/register"));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  QNetworkReply* reply = m_net.post(req, QJsonDocument(QJsonObject{{"displayName", displayName}, {"username", username}, {"password", password}}).toJson());
  connect(reply, &QNetworkReply::finished, this, [this, reply]() {
    reply->deleteLater();
    const QJsonObject res = QJsonDocument::fromJson(reply->readAll()).object();
    if (reply->error() != QNetworkReply::NoError || !res.value("success").toBool()) {
      emit authChanged(false, res.value("error").toString("Registration failed"));
      return;
    }
    const QJsonObject u = res.value("user").toObject();
    if (res.contains("state")) m_state = AppState::fromJson(res.value("state").toObject());
    m_state.username = u.value("username").toString();
    m_state.displayName = u.value("displayName").toString();
    m_state.authToken = res.value("token").toString();
    saveCredentials();
    saveLocal();
    emit authChanged(true, QString("Created account @%1").arg(m_state.username));
    emit dataChanged();
  });
}

void DataStore::logout() {
  m_state.username.clear();
  m_state.displayName.clear();
  m_state.authToken.clear();
  saveCredentials();
  emit authChanged(false, "Switched to Local Guest Mode");
  emit dataChanged();
}

void DataStore::syncFromServer() {
  if (m_liveRunning || m_state.settings.serverUrl.isEmpty()) return;
  const bool hasToken = !m_state.authToken.isEmpty();
  QNetworkRequest req(QUrl(m_state.settings.serverUrl + (hasToken ? "/api/user/state" : "/api/state")));
  if (hasToken) req.setRawHeader("Authorization", ("Bearer " + m_state.authToken).toUtf8());

  QNetworkReply* reply = m_net.get(req);
  connect(reply, &QNetworkReply::finished, this, [this, reply, hasToken]() {
    reply->deleteLater();
    if (m_liveRunning || reply->error() != QNetworkReply::NoError) return;
    const QJsonObject res = QJsonDocument::fromJson(reply->readAll()).object();
    const QJsonObject stateObj = hasToken ? res.value("state").toObject() : res.value("data").toObject();
    if (stateObj.isEmpty()) return;

    const AppState serverSt = AppState::fromJson(stateObj);
    const QString user = m_state.username, name = m_state.displayName, tok = m_state.authToken;
    m_state = mergeStatesSafely(m_state, serverSt);
    m_state.username = user;
    m_state.displayName = name;
    m_state.authToken = tok;
    saveLocal();
    emit dataChanged();
  });
}

void DataStore::pushToServer() {
  if (m_state.settings.serverUrl.isEmpty() || !m_customDir.isEmpty()) return;
  const bool hasToken = !m_state.authToken.isEmpty();
  QNetworkRequest req(QUrl(m_state.settings.serverUrl + (hasToken ? "/api/user/state" : "/api/state")));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  if (hasToken) req.setRawHeader("Authorization", ("Bearer " + m_state.authToken).toUtf8());

  QJsonObject payload = m_state.toJson();
  payload["clientToday"] = getTodayDateString();
  QNetworkReply* reply = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));
  connect(reply, &QNetworkReply::finished, reply, &QNetworkReply::deleteLater);
}

bool DataStore::exportBackup(const QString& filePath, QString& errMsg) const {
  QFile f(filePath);
  if (!f.open(QIODevice::WriteOnly)) {
    errMsg = f.errorString();
    return false;
  }
  f.write(QJsonDocument(m_state.toJson()).toJson(QJsonDocument::Indented));
  return true;
}

bool DataStore::importBackup(const QString& filePath, QString& errMsg) {
  QFile f(filePath);
  if (!f.open(QIODevice::ReadOnly)) {
    errMsg = f.errorString();
    return false;
  }
  const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
  if (!doc.isObject()) {
    errMsg = "Invalid JSON backup file.";
    return false;
  }
  const QString user = m_state.username, name = m_state.displayName, tok = m_state.authToken;
  m_state = AppState::fromJson(doc.object());
  m_state.username = user;
  m_state.displayName = name;
  m_state.authToken = tok;
  saveLocal();
  pushToServer();
  emit dataChanged();
  return true;
}

} // namespace deepstudy
