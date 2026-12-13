#include "core/Models.h"

#include <QDateTime>

namespace deepstudy {

QString courseTypeToString(CourseType type) {
  switch (type) {
    case CourseType::Pdf:
      return "pdf";
    case CourseType::General:
      return "general";
    case CourseType::Video:
    default:
      return "video";
  }
}

CourseType courseTypeFromString(const QString& str) {
  const QString low = str.trimmed().toLower();
  if (low == "pdf") return CourseType::Pdf;
  if (low == "general") return CourseType::General;
  return CourseType::Video;
}

QJsonObject StudyTask::toJson() const {
  QJsonObject o;
  o["id"] = id;
  o["title"] = title;
  if (!timeStr.isEmpty()) o["timeStr"] = timeStr;
  o["timestampSeconds"] = timestampSeconds;
  o["pageNumber"] = pageNumber;
  o["completed"] = completed;
  o["completedAt"] = completedAt.isEmpty() ? QJsonValue(QJsonValue::Null) : QJsonValue(completedAt);
  return o;
}

StudyTask StudyTask::fromJson(const QJsonObject& obj) {
  StudyTask t;
  t.id = obj.value("id").toString();
  t.title = obj.value("title").toString();
  t.timeStr = obj.value("timeStr").toString();
  t.timestampSeconds = obj.value("timestampSeconds").toInteger(0);
  t.pageNumber = obj.value("pageNumber").toInt(0);
  t.completed = obj.value("completed").toBool(false);
  if (!obj.value("completedAt").isNull()) t.completedAt = obj.value("completedAt").toString();
  return t;
}

QJsonObject Course::toJson() const {
  QJsonObject o;
  o["id"] = id;
  o["type"] = courseTypeToString(type);
  o["title"] = title;
  o["platform"] = platform;
  o["totalDurationSeconds"] = totalDurationSeconds;
  o["currentProgressSeconds"] = currentProgressSeconds;
  o["totalPages"] = totalPages;
  o["currentPage"] = currentPage;
  o["notes"] = notes;
  o["lastUpdated"] = lastUpdated;
  if (manualEditAt > 0) o["_manualEditAt"] = manualEditAt;
  if (allowTaskEdit) o["_allowTaskEdit"] = true;

  QJsonArray arr;
  for (const auto& t : tasks) arr.append(t.toJson());
  o["tasks"] = arr;
  return o;
}

Course Course::fromJson(const QJsonObject& obj) {
  Course c;
  c.id = obj.value("id").toString();
  c.type = courseTypeFromString(obj.value("type").toString("video"));
  c.title = obj.value("title").toString();
  c.platform = obj.value("platform").toString(
      c.type == CourseType::Pdf ? "PDF / Textbook"
      : c.type == CourseType::General ? "General Study" : "YouTube");
  c.totalDurationSeconds = obj.value("totalDurationSeconds").toInteger(c.type == CourseType::Video ? 36000 : 0);
  c.currentProgressSeconds = obj.value("currentProgressSeconds").toInteger(0);
  c.totalPages = c.type == CourseType::Pdf ? qMax(1, obj.value("totalPages").toInt(100)) : obj.value("totalPages").toInt(0);
  c.currentPage = c.type == CourseType::Pdf ? qMax(0, obj.value("currentPage").toInt(0)) : obj.value("currentPage").toInt(0);
  c.notes = obj.value("notes").toString();
  c.lastUpdated = obj.value("lastUpdated").toString();
  c.manualEditAt = obj.value("_manualEditAt").toInteger(0);
  const QJsonArray arr = obj.value("tasks").toArray();
  for (const auto& val : arr) c.tasks.append(StudyTask::fromJson(val.toObject()));
  return c;
}

QJsonObject StudySessionLog::toJson() const {
  QJsonObject o;
  o["id"] = id;
  o["courseId"] = courseId;
  o["courseTitle"] = courseTitle;
  o["courseType"] = courseType;
  o["deltaSeconds"] = deltaSeconds;
  o["pagesRead"] = pagesRead;
  o["studyMode"] = studyMode;
  o["timestamp"] = timestamp;
  o["method"] = method;
  o["notes"] = notes;
  return o;
}

StudySessionLog StudySessionLog::fromJson(const QJsonObject& obj) {
  StudySessionLog s;
  s.id = obj.value("id").toString();
  s.courseId = obj.value("courseId").toString();
  s.courseTitle = obj.value("courseTitle").toString();
  s.courseType = obj.value("courseType").toString("video");
  s.deltaSeconds = obj.value("deltaSeconds").toInteger(0);
  s.pagesRead = obj.value("pagesRead").toInt(0);
  s.studyMode = obj.value("studyMode").toString("general");
  s.timestamp = obj.value("timestamp").toString();
  s.method = obj.value("method").toString("manual");
  s.notes = obj.value("notes").toString();
  return s;
}

void DailyLog::recalculate() {
  qint64 sum = 0;
  for (const auto& s : sessions) {
    if (s.deltaSeconds > 0) sum += s.deltaSeconds;
  }
  totalSeconds = sum;
}

QJsonObject DailyLog::toJson() const {
  QJsonObject o;
  o["date"] = date;
  o["totalSeconds"] = totalSeconds;
  QJsonArray arr;
  for (const auto& s : sessions) arr.append(s.toJson());
  o["sessions"] = arr;
  return o;
}

DailyLog DailyLog::fromJson(const QJsonObject& obj) {
  DailyLog d;
  d.date = obj.value("date").toString();
  d.totalSeconds = obj.value("totalSeconds").toInteger(0);
  const QJsonArray arr = obj.value("sessions").toArray();
  for (const auto& val : arr) d.sessions.append(StudySessionLog::fromJson(val.toObject()));
  return d;
}

QJsonObject ActivityObservation::toJson() const {
  QJsonObject o;
  o["id"] = id;
  o["timestamp"] = timestamp;
  o["activity_type"] = activityType;
  o["subject"] = subject;
  o["topic"] = topic;
  o["is_study_related"] = isStudyRelated;
  o["engagement"] = engagement;
  o["confidence"] = confidence;
  o["evidence"] = QJsonArray::fromStringList(evidence);
  o["reason"] = reason;
  return o;
}

ActivityObservation ActivityObservation::fromJson(const QJsonObject& obj) {
  ActivityObservation a;
  a.id = obj.value("id").toString();
  a.timestamp = obj.value("timestamp").toString();
  a.activityType = obj.value("activity_type").toString("UNKNOWN");
  a.subject = obj.value("subject").toString("Unknown");
  a.topic = obj.value("topic").toString("Unverified");
  a.isStudyRelated = obj.value("is_study_related").toBool(false);
  a.engagement = obj.value("engagement").toString("UNKNOWN");
  a.confidence = obj.value("confidence").toDouble(0.5);
  for (const auto& v : obj.value("evidence").toArray()) a.evidence.append(v.toString());
  a.reason = obj.value("reason").toString();
  return a;
}

QJsonObject CompanionSessionRecord::toJson() const {
  QJsonObject o;
  o["id"] = id;
  o["isActive"] = isActive;
  o["startTime"] = startTimeMs;
  o["endTime"] = endTimeMs > 0 ? QJsonValue(endTimeMs) : QJsonValue(QJsonValue::Null);
  o["totalDurationSec"] = totalDurationSec;
  o["focusedSec"] = focusedSec;
  o["educationalVideoSec"] = educationalVideoSec;
  o["problemSolvingSec"] = problemSolvingSec;
  o["noteTakingSec"] = noteTakingSec;
  o["readingSec"] = readingSec;
  o["distractionSec"] = distractionSec;
  o["breakSec"] = breakSec;
  o["unknownSec"] = unknownSec;
  o["subjects"] = QJsonArray::fromStringList(subjects);
  o["topics"] = QJsonArray::fromStringList(topics);
  o["efficiencyRatio"] = efficiencyRatio;
  QJsonArray tl;
  for (const auto& item : timeline) tl.append(item.toJson());
  o["timeline"] = tl;
  return o;
}

CompanionSessionRecord CompanionSessionRecord::fromJson(const QJsonObject& obj) {
  CompanionSessionRecord r;
  r.id = obj.value("id").toString();
  r.isActive = obj.value("isActive").toBool(false);
  r.startTimeMs = obj.value("startTime").toInteger(0);
  r.endTimeMs = obj.value("endTime").toInteger(0);
  r.totalDurationSec = obj.value("totalDurationSec").toInteger(0);
  r.focusedSec = obj.value("focusedSec").toInteger(0);
  r.educationalVideoSec = obj.value("educationalVideoSec").toInteger(0);
  r.problemSolvingSec = obj.value("problemSolvingSec").toInteger(0);
  r.noteTakingSec = obj.value("noteTakingSec").toInteger(0);
  r.readingSec = obj.value("readingSec").toInteger(0);
  r.distractionSec = obj.value("distractionSec").toInteger(0);
  r.breakSec = obj.value("breakSec").toInteger(0);
  r.unknownSec = obj.value("unknownSec").toInteger(0);
  for (const auto& v : obj.value("subjects").toArray()) r.subjects.append(v.toString());
  for (const auto& v : obj.value("topics").toArray()) r.topics.append(v.toString());
  r.efficiencyRatio = obj.value("efficiencyRatio").toDouble(0.0);
  for (const auto& v : obj.value("timeline").toArray()) r.timeline.append(ActivityObservation::fromJson(v.toObject()));
  return r;
}

QJsonObject TrackedTopic::toJson() const {
  QJsonObject o;
  o["id"] = id;
  o["name"] = name;
  o["subject"] = subject;
  o["state"] = state;
  o["studySeconds"] = studySeconds;
  o["firstObserved"] = firstObserved;
  o["lastStudied"] = lastStudied;
  return o;
}

TrackedTopic TrackedTopic::fromJson(const QJsonObject& obj) {
  TrackedTopic t;
  t.id = obj.value("id").toString();
  t.name = obj.value("name").toString();
  t.subject = obj.value("subject").toString("General Study");
  t.state = obj.value("state").toString("STUDIED");
  t.studySeconds = obj.value("studySeconds").toInteger(0);
  t.firstObserved = obj.value("firstObserved").toString();
  t.lastStudied = obj.value("lastStudied").toString();
  return t;
}

QJsonObject GamificationBadge::toJson() const {
  return {{"id", id}, {"title", title}, {"desc", desc}, {"unlockedAt", unlockedAt}};
}

GamificationBadge GamificationBadge::fromJson(const QJsonObject& obj) {
  return {obj.value("id").toString(), obj.value("title").toString(), obj.value("desc").toString(), obj.value("unlockedAt").toString()};
}

QJsonObject WeeklyChallenge::toJson() const {
  return {{"id", id}, {"title", title}, {"xp", xp}, {"completed", completed}};
}

WeeklyChallenge WeeklyChallenge::fromJson(const QJsonObject& obj) {
  return {obj.value("id").toString(), obj.value("title").toString(), obj.value("xp").toInt(50), obj.value("completed").toBool(false)};
}

QJsonObject GamificationState::toJson() const {
  QJsonArray bArr, cArr;
  for (const auto& b : badges) bArr.append(b.toJson());
  for (const auto& c : challenges) cArr.append(c.toJson());
  return {
      {"xp", xp},
      {"level", level},
      {"dailyXpEarned", dailyXpEarned},
      {"dailyXpDate", dailyXpDate},
      {"dailyXpCap", dailyXpCap},
      {"badges", bArr},
      {"challenges", cArr},
  };
}

GamificationState GamificationState::fromJson(const QJsonObject& obj) {
  GamificationState g;
  g.xp = obj.value("xp").toInt(0);
  g.level = qMax(1, obj.value("level").toInt(1));
  g.dailyXpEarned = obj.value("dailyXpEarned").toInt(0);
  g.dailyXpDate = obj.value("dailyXpDate").toString();
  g.dailyXpCap = obj.value("dailyXpCap").toInt(500);
  for (const auto& b : obj.value("badges").toArray()) g.badges.append(GamificationBadge::fromJson(b.toObject()));
  for (const auto& c : obj.value("challenges").toArray()) g.challenges.append(WeeklyChallenge::fromJson(c.toObject()));
  if (g.challenges.isEmpty()) {
    g.challenges = {
        {"ch_first_session", "Complete your first study session", 50, false},
        {"ch_focus_30", "Achieve 30 minutes of focused study in one day", 75, false},
        {"ch_recall_verified", "Verify understanding of a topic with Active Recall", 100, false},
        {"ch_zero_distraction", "Complete a 25+ min session with >85% efficiency", 120, false},
    };
  }
  return g;
}

QJsonObject RewardItem::toJson() const {
  return {{"id", id}, {"name", name}, {"description", description}, {"costXp", costXp}, {"category", category}, {"redeemedCount", redeemedCount}};
}

RewardItem RewardItem::fromJson(const QJsonObject& obj) {
  return {
      obj.value("id").toString(),
      obj.value("name").toString(),
      obj.value("description").toString(),
      obj.value("costXp").toInt(100),
      obj.value("category").toString("Leisure"),
      obj.value("redeemedCount").toInt(0),
  };
}

QJsonObject RedemptionRecord::toJson() const {
  return {{"id", id}, {"rewardId", rewardId}, {"name", name}, {"costXp", costXp}, {"redeemedAt", redeemedAt}};
}

RedemptionRecord RedemptionRecord::fromJson(const QJsonObject& obj) {
  return {obj.value("id").toString(), obj.value("rewardId").toString(), obj.value("name").toString(), obj.value("costXp").toInt(0), obj.value("redeemedAt").toString()};
}

QJsonObject MemeFocusConfig::toJson() const {
  QStringList disabled = disabledClipIds.values();
  return {
      {"enabled", enabled},
      {"chaosMode", chaosMode},
      {"chaosCount", chaosCount},
      {"gracePeriodSec", gracePeriodSec},
      {"soundEnabled", soundEnabled},
      {"triggerOnAiDistraction", triggerOnAiDistraction},
      {"triggerOnInactive", triggerOnInactive},
      {"triggerOnFocusLost", triggerOnFocusLost},
      {"disabledClipIds", QJsonArray::fromStringList(disabled)},
  };
}

MemeFocusConfig MemeFocusConfig::fromJson(const QJsonObject& obj) {
  MemeFocusConfig cfg;
  cfg.enabled = obj.value("enabled").toBool(true);
  cfg.chaosMode = obj.value("chaosMode").toBool(false);
  cfg.chaosCount = qBound(2, obj.value("chaosCount").toInt(3), 4);
  cfg.gracePeriodSec = qBound(0.0, obj.value("gracePeriodSec").toDouble(3.0), 15.0);
  cfg.soundEnabled = obj.value("soundEnabled").toBool(true);
  cfg.triggerOnAiDistraction = obj.value("triggerOnAiDistraction").toBool(true);
  cfg.triggerOnInactive = obj.value("triggerOnInactive").toBool(true);
  cfg.triggerOnFocusLost = obj.value("triggerOnFocusLost").toBool(obj.value("triggerOnTabSwitch").toBool(false));
  for (const auto& v : obj.value("disabledClipIds").toArray()) cfg.disabledClipIds.insert(v.toString());
  return cfg;
}

QJsonObject AppSettings::toJson() const {
  return {
      {"dailyGoalHours", dailyGoalHours},
      {"ollamaUrl", ollamaUrl},
      {"visionModel", visionModel},
      {"serverUrl", serverUrl},
      {"geminiApiKey", geminiApiKey},
      {"soundEffects", soundEffects},
      {"memeFocus", memeFocus.toJson()},
  };
}

AppSettings AppSettings::fromJson(const QJsonObject& obj) {
  AppSettings s;
  s.dailyGoalHours = qMax(0.5, obj.value("dailyGoalHours").toDouble(2.5));
  if (!obj.value("ollamaUrl").toString().isEmpty()) s.ollamaUrl = obj.value("ollamaUrl").toString();
  if (!obj.value("visionModel").toString().isEmpty()) s.visionModel = obj.value("visionModel").toString();
  if (!obj.value("serverUrl").toString().isEmpty()) s.serverUrl = obj.value("serverUrl").toString();
  s.geminiApiKey = obj.value("geminiApiKey").toString();
  s.soundEffects = obj.value("soundEffects").toBool(true);
  s.memeFocus = MemeFocusConfig::fromJson(obj.value("memeFocus").toObject());
  return s;
}

QJsonObject AppState::toJson() const {
  QJsonArray coursesArr;
  for (const auto& c : courses) coursesArr.append(c.toJson());

  QJsonObject logsObj;
  for (auto it = dailyLogs.constBegin(); it != dailyLogs.constEnd(); ++it) {
    logsObj[it.key()] = it.value().toJson();
  }

  QJsonArray sessArr, rewardsArr, redArr;
  for (const auto& s : companionSessions) sessArr.append(s.toJson());
  for (const auto& r : rewards) rewardsArr.append(r.toJson());
  for (const auto& rd : redemptions) redArr.append(rd.toJson());

  QJsonObject topicsObj;
  for (auto it = trackedTopics.constBegin(); it != trackedTopics.constEnd(); ++it) {
    topicsObj[it.key()] = it.value().toJson();
  }

  QJsonObject companion;
  companion["sessions"] = sessArr;
  companion["topics"] = topicsObj;
  companion["gamification"] = gamification.toJson();
  companion["rewards"] = rewardsArr;
  companion["redemptions"] = redArr;

  QJsonObject root;
  root["courses"] = coursesArr;
  root["dailyLogs"] = logsObj;
  root["settings"] = settings.toJson();
  root["studyCompanion"] = companion;
  root["activeCourseId"] = activeCourseId;
  root["updatedAt"] = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
  return root;
}

AppState AppState::fromJson(const QJsonObject& obj) {
  AppState st;
  for (const auto& v : obj.value("courses").toArray()) {
    Course c = Course::fromJson(v.toObject());
    if (!c.id.isEmpty()) st.courses.append(c);
  }
  const QJsonObject logsObj = obj.value("dailyLogs").toObject();
  for (auto it = logsObj.constBegin(); it != logsObj.constEnd(); ++it) {
    DailyLog dl = DailyLog::fromJson(it.value().toObject());
    if (dl.date.isEmpty()) dl.date = it.key();
    st.dailyLogs.insert(it.key(), dl);
  }
  st.settings = AppSettings::fromJson(obj.value("settings").toObject());

  const QJsonObject sc = obj.value("studyCompanion").toObject();
  for (const auto& v : sc.value("sessions").toArray()) {
    st.companionSessions.append(CompanionSessionRecord::fromJson(v.toObject()));
  }
  const QJsonObject topObj = sc.value("topics").toObject();
  for (auto it = topObj.constBegin(); it != topObj.constEnd(); ++it) {
    st.trackedTopics.insert(it.key(), TrackedTopic::fromJson(it.value().toObject()));
  }
  st.gamification = GamificationState::fromJson(sc.value("gamification").toObject());
  for (const auto& v : sc.value("rewards").toArray()) st.rewards.append(RewardItem::fromJson(v.toObject()));
  for (const auto& v : sc.value("redemptions").toArray()) st.redemptions.append(RedemptionRecord::fromJson(v.toObject()));

  st.activeCourseId = obj.value("activeCourseId").toString();
  if (st.courses.isEmpty()) {
    return AppState::createCleanDefault();
  }
  if (st.rewards.isEmpty()) {
    st.rewards = AppState::createCleanDefault().rewards;
  }
  if (st.activeCourseId.isEmpty()) st.activeCourseId = st.courses.first().id;
  return st;
}

AppState AppState::createCleanDefault(const QString& ownerName) {
  AppState st;
  const QString nowIso = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);

  Course def;
  def.id = "course_default_10h";
  def.type = CourseType::Video;
  def.title = QString("%1's Study Course").arg(ownerName);
  def.platform = "YouTube";
  def.totalDurationSeconds = 36000;
  def.lastUpdated = nowIso;
  def.tasks = {
      {"t1", "00:00:00 - Introduction & Foundations", "00:00:00", 0, 0, false, ""},
      {"t2", "01:30:00 - Core Concepts", "01:30:00", 5400, 0, false, ""},
      {"t3", "05:00:00 - Practical Project", "05:00:00", 18000, 0, false, ""},
  };

  st.courses.append(def);
  st.activeCourseId = def.id;
  st.gamification = GamificationState::fromJson({});
  st.rewards = {
      {"r1", "30 Minutes of Gaming", "Enjoy guilt-free gaming after studying", 150, "Leisure", 0},
      {"r2", "Watch an Episode / Movie", "Watch an episode of your favorite show", 200, "Entertainment", 0},
      {"r3", "Special Snack / Coffee", "Treat yourself to your favorite drink or treat", 100, "Treat", 0},
      {"r4", "Afternoon Off / Walk", "Take a relaxed walk outside or take a break", 80, "Health", 0},
  };
  return st;
}

} // namespace deepstudy
