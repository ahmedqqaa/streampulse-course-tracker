#include "core/FormatUtils.h"

#include <QDateTime>
#include <QRegularExpression>
#include <algorithm>
#include <cmath>

namespace deepstudy {

QString formatSeconds(qint64 totalSec, bool forceHours) {
  const qint64 sec = qMax<qint64>(0, totalSec);
  const qint64 h = sec / 3600;
  const qint64 m = (sec % 3600) / 60;
  const qint64 s = sec % 60;
  if (h > 0 || forceHours) {
    return QString("%1:%2:%3")
        .arg(h, 2, 10, QLatin1Char('0'))
        .arg(m, 2, 10, QLatin1Char('0'))
        .arg(s, 2, 10, QLatin1Char('0'));
  }
  return QString("%1:%2").arg(m, 2, 10, QLatin1Char('0')).arg(s, 2, 10, QLatin1Char('0'));
}

QString formatDurationHuman(qint64 totalSec) {
  if (totalSec <= 0) return "0 min";
  const qint64 h = totalSec / 3600;
  const qint64 m = (totalSec % 3600) / 60;
  const qint64 s = totalSec % 60;
  if (h > 0 && m > 0) return QString("%1h %2m").arg(h).arg(m);
  if (h > 0) return QString("%1 hr%2").arg(h).arg(h > 1 ? "s" : "");
  if (m > 0 && s > 0) return QString("%1m %2s").arg(m).arg(s);
  if (m > 0) return QString("%1 min%2").arg(m).arg(m != 1 ? "s" : "");
  return QString("%1s").arg(s);
}

qint64 parseTimestamp(const QString& str) {
  const QString cleaned = str.trimmed();
  if (cleaned.isEmpty()) return 0;

  // Natural language duration: "1h 30m", "2h", "45 mins"
  QRegularExpression hrRe(R"(\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b)", QRegularExpression::CaseInsensitiveOption);
  QRegularExpression minRe(R"(\b(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b)", QRegularExpression::CaseInsensitiveOption);
  QRegularExpression secRe(R"(\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b)", QRegularExpression::CaseInsensitiveOption);
  auto hm = hrRe.match(cleaned);
  auto mm = minRe.match(cleaned);
  auto sm = secRe.match(cleaned);
  if (hm.hasMatch() || mm.hasMatch() || sm.hasMatch()) {
    double tot = 0.0;
    if (hm.hasMatch()) tot += hm.captured(1).toDouble() * 3600.0;
    if (mm.hasMatch()) tot += mm.captured(1).toDouble() * 60.0;
    if (sm.hasMatch()) tot += sm.captured(1).toDouble();
    return static_cast<qint64>(std::llround(tot));
  }

  if (cleaned.endsWith('h', Qt::CaseInsensitive)) {
    bool ok = false;
    const double val = cleaned.left(cleaned.size() - 1).toDouble(&ok);
    if (ok) return static_cast<qint64>(std::llround(val * 3600.0));
  }

  QRegularExpression tsRe(R"((\d{1,2}):(\d{2})(?::(\d{2}))?)");
  auto tm = tsRe.match(cleaned);
  if (tm.hasMatch()) {
    const qint64 p0 = tm.captured(1).toLongLong();
    const qint64 p1 = tm.captured(2).toLongLong();
    if (!tm.captured(3).isEmpty()) {
      const qint64 p2 = tm.captured(3).toLongLong();
      return p0 * 3600 + p1 * 60 + p2;
    }
    return p0 * 60 + p1;
  }

  bool ok = false;
  const qint64 rawNum = cleaned.toLongLong(&ok);
  return ok ? qMax<qint64>(0, rawNum) : 0;
}

QString getTodayDateString() {
  return QDate::currentDate().toString("yyyy-MM-dd");
}

CourseMeta computeCourseMeta(const Course& c, qint64 liveMonitorBonusSec) {
  CourseMeta meta;
  meta.type = c.type;
  meta.tasksTotal = c.tasks.size();
  for (const auto& t : c.tasks) {
    if (t.completed) meta.tasksCompleted++;
  }

  if (c.type == CourseType::Pdf) {
    const qint64 totalReadSec = c.currentProgressSeconds + liveMonitorBonusSec;
    const int total = qMax(1, c.totalPages);
    const int current = qBound(0, c.currentPage, total);
    const int remaining = qMax(0, total - current);
    const int pct = qMin(100, static_cast<int>(std::llround((static_cast<double>(current) / total) * 100.0)));
    meta.badgeText = c.platform.isEmpty() ? "PDF / Book" : c.platform;
    meta.durationBadgeText = QString("%1 Pages%2")
                                 .arg(total)
                                 .arg(totalReadSec > 0 ? (" • " + formatDurationHuman(totalReadSec) + " read") : "");
    meta.progressLabelCurrent = "Current Page:";
    meta.progressLabelTotal = "Total Pages:";
    meta.progressLabelRemaining = "Remaining:";
    meta.currentFormatted = QString("Page %1").arg(current);
    meta.totalFormatted = QString("%1 Pages").arg(total);
    meta.remainingFormatted = QString("%1 page%2").arg(remaining).arg(remaining != 1 ? "s" : "");
    meta.barStartLabel = "Page 0 (Start)";
    meta.barCurrentLabel = QString("Page %1 Read").arg(current);
    meta.barTotalLabel = QString("Page %1 (Finish)").arg(total);
    meta.percent = pct;
    meta.current = current;
    meta.total = total;
    meta.remaining = remaining;
    return meta;
  }

  if (c.type == CourseType::General) {
    const qint64 loggedSec = c.currentProgressSeconds + liveMonitorBonusSec;
    const qint64 targetSec = c.totalDurationSeconds;
    int pct = 0;
    if (targetSec > 0) pct = qMin(100, static_cast<int>(std::llround((static_cast<double>(loggedSec) / targetSec) * 100.0)));
    else if (meta.tasksTotal > 0) pct = static_cast<int>(std::llround((static_cast<double>(meta.tasksCompleted) / meta.tasksTotal) * 100.0));

    const qint64 remainingSec = targetSec > 0 ? qMax<qint64>(0, targetSec - loggedSec) : 0;
    meta.badgeText = c.platform.isEmpty() ? "General Study" : c.platform;
    meta.durationBadgeText = targetSec > 0
        ? QString("Target: %1h Study").arg(static_cast<double>(targetSec) / 3600.0, 0, 'f', 1)
        : QString("%1/%2 Milestones").arg(meta.tasksCompleted).arg(meta.tasksTotal);
    meta.progressLabelCurrent = "Time Studied:";
    meta.progressLabelTotal = targetSec > 0 ? "Target Hours:" : "Tasks Done:";
    meta.progressLabelRemaining = targetSec > 0 ? "Remaining:" : "Remaining Tasks:";
    meta.currentFormatted = formatDurationHuman(loggedSec);
    meta.totalFormatted = targetSec > 0 ? formatDurationHuman(targetSec) : QString("%1 Tasks").arg(meta.tasksTotal);
    meta.remainingFormatted = targetSec > 0 ? formatDurationHuman(remainingSec) : QString("%1 Left").arg(meta.tasksTotal - meta.tasksCompleted);
    meta.barStartLabel = "0h (Start)";
    meta.barCurrentLabel = formatDurationHuman(loggedSec) + " Studied";
    meta.barTotalLabel = targetSec > 0 ? formatDurationHuman(targetSec) + " Goal" : QString("%1 Milestones").arg(meta.tasksTotal);
    meta.percent = pct;
    meta.current = targetSec > 0 ? loggedSec : meta.tasksCompleted;
    meta.total = targetSec > 0 ? targetSec : qMax(1, meta.tasksTotal);
    meta.remaining = targetSec > 0 ? remainingSec : qMax(0, meta.tasksTotal - meta.tasksCompleted);
    return meta;
  }

  // Video course
  const qint64 watchedSec = c.currentProgressSeconds;
  const qint64 totalSec = qMax<qint64>(1, c.totalDurationSeconds);
  const qint64 remainingSec = qMax<qint64>(0, totalSec - watchedSec);
  const int pct = qMin(100, static_cast<int>(std::llround((static_cast<double>(watchedSec) / totalSec) * 100.0)));
  meta.badgeText = c.platform.isEmpty() ? "YouTube Course" : c.platform;
  meta.durationBadgeText = QString("%1 Hours Course").arg(static_cast<double>(totalSec) / 3600.0, 0, 'f', 1);
  meta.progressLabelCurrent = "Current Progress:";
  meta.progressLabelTotal = "Total Duration:";
  meta.progressLabelRemaining = "Remaining:";
  meta.currentFormatted = formatSeconds(watchedSec);
  meta.totalFormatted = formatSeconds(totalSec);
  meta.remainingFormatted = formatSeconds(remainingSec);
  meta.barStartLabel = "00:00:00 (Start)";
  meta.barCurrentLabel = formatSeconds(watchedSec) + " Watched";
  meta.barTotalLabel = formatSeconds(totalSec) + " (Finish)";
  meta.percent = pct;
  meta.current = watchedSec;
  meta.total = totalSec;
  meta.remaining = remainingSec;
  return meta;
}

QList<StudyTask> parseYouTubeChapters(const QString& rawText) {
  QList<StudyTask> chapters;
  QRegularExpression re(R"((?:\[|\(|\b)(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\)|\b)\s*[-:—]?\s*(.+))");
  qint64 baseMs = QDateTime::currentMSecsSinceEpoch();
  int idx = 0;

  for (const QString& rawLine : rawText.split('\n')) {
    const QString line = rawLine.trimmed();
    if (line.isEmpty()) continue;
    auto m = re.match(line);
    if (m.hasMatch()) {
      StudyTask t;
      t.id = QString("t_%1_%2").arg(baseMs).arg(++idx);
      t.timeStr = m.captured(1);
      t.title = m.captured(2).trimmed();
      t.timestampSeconds = parseTimestamp(t.timeStr);
      chapters.append(t);
    }
  }
  std::sort(chapters.begin(), chapters.end(), [](const StudyTask& a, const StudyTask& b) {
    return a.timestampSeconds < b.timestampSeconds;
  });
  return chapters;
}

QList<StudyTask> parseStudyOutline(const QString& rawText, CourseType mode) {
  QList<StudyTask> items;
  QRegularExpression bulletRe(R"(^[-*•]\s*)");
  QRegularExpression leadPdf1(R"(^(?:page|pg|p\.?)\s*(\d+)\s*[-:—.]?\s*(.+)$)", QRegularExpression::CaseInsensitiveOption);
  QRegularExpression leadPdf2(R"(^(\d{1,5})\s*[-:—]\s*(.+)$)");
  QRegularExpression trailPdf(R"(^(.+?)\s*(?:\(|\[)?(?:page|pg|p\.?)\s*(\d+)(?:\)|\])?$)", QRegularExpression::CaseInsensitiveOption);

  qint64 baseMs = QDateTime::currentMSecsSinceEpoch();
  int idx = 0;

  for (const QString& rawLine : rawText.split('\n')) {
    QString line = rawLine.trimmed().remove(bulletRe);
    if (line.isEmpty()) continue;

    StudyTask t;
    t.id = QString("t_%1_%2").arg(baseMs).arg(++idx);
    t.title = line;

    if (mode == CourseType::Pdf) {
      auto m1 = leadPdf1.match(line);
      auto m2 = leadPdf2.match(line);
      auto m3 = trailPdf.match(line);
      if (m1.hasMatch()) {
        t.pageNumber = m1.captured(1).toInt();
        t.title = m1.captured(2).trimmed();
      } else if (m2.hasMatch()) {
        t.pageNumber = m2.captured(1).toInt();
        t.title = m2.captured(2).trimmed();
      } else if (m3.hasMatch()) {
        t.title = m3.captured(1).trimmed();
        t.pageNumber = m3.captured(2).toInt();
      } else if (idx == 1) {
        t.pageNumber = 1;
      }
    }
    items.append(t);
  }

  if (mode == CourseType::Pdf) {
    std::sort(items.begin(), items.end(), [](const StudyTask& a, const StudyTask& b) {
      return a.pageNumber < b.pageNumber;
    });
  }
  return items;
}

} // namespace deepstudy
