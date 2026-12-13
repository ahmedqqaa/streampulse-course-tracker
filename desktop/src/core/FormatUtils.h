#pragma once

#include "core/Models.h"
#include <QDate>
#include <QList>
#include <QString>

namespace deepstudy {

QString formatSeconds(qint64 totalSec, bool forceHours = true);
QString formatDurationHuman(qint64 totalSec);
qint64 parseTimestamp(const QString& str);
QString getTodayDateString();
CourseMeta computeCourseMeta(const Course& course, qint64 liveMonitorBonusSec = 0);

QList<StudyTask> parseYouTubeChapters(const QString& rawText);
QList<StudyTask> parseStudyOutline(const QString& rawText, CourseType mode);

} // namespace deepstudy
