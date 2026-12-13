#include "ai/CompanionMonitor.h"

#include "ai/FrameMetrics.h"
#include "ai/NativeOcrEngine.h"
#include "ai/ScreenCaptureService.h"
#include "core/DataStore.h"
#include "core/FormatUtils.h"
#include <QDateTime>
#include <QtConcurrent/QtConcurrentRun>
#include <QFutureWatcher>
#include <cmath>

namespace deepstudy {

CompanionMonitor::CompanionMonitor(DataStore* store, OllamaClient* ollama, QObject* parent)
    : QObject(parent), m_store(store), m_ollama(ollama) {
  m_clockTimer.setInterval(1000);
  connect(&m_clockTimer, &QTimer::timeout, this, &CompanionMonitor::onClockTick);
  connect(&m_sampleTimer, &QTimer::timeout, this, &CompanionMonitor::onSampleTick);

  if (m_ollama) {
    connect(m_ollama, &OllamaClient::frameClassified, this, [this](const ActivityObservation& obs, const QString& err) {
      m_aiInFlight = false;
      if (m_running) {
        if (err.isEmpty()) {
          applyAiClassification(obs);
          emit lockStatusChanged("AI Ready");
        } else {
          emit lockStatusChanged("AI Offline (Idle & PDF Track Active)");
        }
      }
    });
  }
}

void CompanionMonitor::startSession(const QString& targetCourseId, int screenIndex, int intervalSec,
                                    double sensitivityThreshold, qint64 staticIdleTimeoutMs) {
  stopSession();
  m_targetCourseId = targetCourseId;
  m_screenIndex = screenIndex;
  m_intervalSec = qMax(3, intervalSec);
  m_sensitivityThreshold = qBound(0.005, sensitivityThreshold, 0.5);
  m_idleTimeoutMs = staticIdleTimeoutMs <= 0 ? 0 : staticIdleTimeoutMs;

  m_running = true;
  m_paused = false;
  m_aiInFlight = false;
  m_ocrInFlight = false;
  m_hasResult = false;
  m_lastTickMs = QDateTime::currentMSecsSinceEpoch();
  m_lastAiMs = 0;
  m_lastMovementMs = m_lastTickMs;
  m_staticVideoCount = 0;
  m_prevGrid.clear();
  m_pdfPageHistory.clear();
  m_verifiedPagesSet.clear();

  const Course* c = m_store ? m_store->findCourse(targetCourseId) : nullptr;
  m_metrics = {};
  m_metrics.confirmedPage = (c && c->type == CourseType::Pdf) ? c->currentPage : 0;
  m_dwellPage = m_metrics.confirmedPage;
  m_dwellFocusedSec = 0;

  m_lastResult = {};
  m_sessionRecord = {};
  m_sessionRecord.id = QString("sess_%1").arg(m_lastTickMs);
  m_sessionRecord.isActive = true;
  m_sessionRecord.startTimeMs = m_lastTickMs;

  if (m_store) m_store->setLiveMonitorState(true, 0, targetCourseId);
  m_clockTimer.start();
  m_sampleTimer.start(m_intervalSec * 1000);

  emit runningChanged(true, false);
  emit metricsUpdated(m_metrics);
  QTimer::singleShot(350, this, [this]() {
    if (m_running && !m_paused) sampleNow();
  });
}

void CompanionMonitor::stopSession() {
  if (!m_running) return;
  m_clockTimer.stop();
  m_sampleTimer.stop();
  m_running = false;
  m_paused = false;
  m_aiInFlight = false;

  const qint64 focused = m_metrics.focusedSec;
  const int effPct = m_metrics.hasVerifiedEfficiency() ? m_metrics.efficiencyPercent() : 0;

  m_sessionRecord.isActive = false;
  m_sessionRecord.endTimeMs = QDateTime::currentMSecsSinceEpoch();
  m_sessionRecord.totalDurationSec = m_metrics.totalElapsedSec;
  m_sessionRecord.focusedSec = focused;
  m_sessionRecord.readingSec = m_metrics.readingSec;
  m_sessionRecord.educationalVideoSec = m_metrics.videoSec;
  m_sessionRecord.problemSolvingSec = m_metrics.problemSolvingSec;
  m_sessionRecord.noteTakingSec = m_metrics.noteTakingSec;
  m_sessionRecord.distractionSec = m_metrics.distractionSec;
  m_sessionRecord.unknownSec = m_metrics.unknownSec;
  m_sessionRecord.efficiencyRatio = static_cast<double>(effPct) / 100.0;

  QStringList recallTopics = m_sessionRecord.topics;
  if (m_store) {
    m_store->setLiveMonitorState(false, 0, QString());
    if (focused >= 15) {
      m_store->state().companionSessions.prepend(m_sessionRecord);
      Course* c = m_store->findCourse(m_targetCourseId);
      QString mode = "general";
      if (m_metrics.readingSec >= m_metrics.videoSec && m_metrics.readingSec > 0) mode = "reading";
      else if (m_metrics.problemSolvingSec > m_metrics.videoSec) mode = "problem_solving";
      else if (c && c->type == CourseType::Pdf) mode = "reading";

      const int pagesRead = (c && c->type == CourseType::Pdf) ? m_verifiedPagesSet.size() : 0;
      const QString note = QString("AI Study Companion: %1% Focus (%2 studied%3)")
                               .arg(effPct)
                               .arg(formatDurationHuman(focused))
                               .arg(pagesRead > 0 ? QString(" • +%1 verified pages").arg(pagesRead) : "");

      m_store->logStudySession(m_targetCourseId, focused, "ai_study_companion", mode, pagesRead, -1, note);
      m_store->awardXp(25, "Completed Study Session");
      if (effPct >= 85 && focused >= 300) m_store->awardXp(20, "Elite Focus Bonus (85%+ Focus)");
    }
  }

  emit runningChanged(false, false);
  emit distractionCleared();
  emit sessionFinished(m_sessionRecord, recallTopics);
}

void CompanionMonitor::togglePause() {
  if (!m_running) return;
  m_paused = !m_paused;
  m_lastTickMs = QDateTime::currentMSecsSinceEpoch();
  emit runningChanged(m_running, m_paused);
}

void CompanionMonitor::sampleNow() {
  if (!m_running || m_paused) return;
  const QImage raw = ScreenCaptureService::captureScreen(m_screenIndex);
  if (raw.isNull()) {
    emit lockStatusChanged("Screen Capture Unavailable");
    return;
  }
  const QImage scaled = downscaleToMaxDim(raw, 1024);
  emit previewUpdated(scaled.scaled(360, 202, Qt::KeepAspectRatio, Qt::SmoothTransformation));
  processCapturedFrame(scaled, true);
}

void CompanionMonitor::confirmPendingPdfJump() {
  if (m_metrics.pendingJumpPage <= 0 || !m_store) return;
  const int p = m_metrics.pendingJumpPage;
  m_metrics.pendingJumpPage = 0;
  m_pdfPageHistory = {p, p};
  Course* c = m_store->findCourse(m_targetCourseId);
  if (c && c->type == CourseType::Pdf) {
    c->currentPage = qBound(1, p, qMax(1, c->totalPages));
    c->lastUpdated = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
    for (auto& t : c->tasks) {
      if (t.pageNumber > 0 && t.pageNumber <= c->currentPage && !t.completed) {
        t.completed = true;
        t.completedAt = c->lastUpdated;
      }
    }
    m_metrics.confirmedPage = c->currentPage;
    m_dwellPage = c->currentPage;
    m_dwellFocusedSec = 0;
    m_store->saveLocal();
    emit pdfProgressUpdated(c->currentPage, c->totalPages, m_verifiedPagesSet.size(),
                            QString("Jumped to Page %1/%2").arg(c->currentPage).arg(c->totalPages));
  }
  emit metricsUpdated(m_metrics);
}

void CompanionMonitor::setPinnedPdfRegion(const QRectF& normalizedRect) {
  m_pinnedPdfRegion = normalizedRect;
}

void CompanionMonitor::clearPinnedPdfRegion() {
  m_pinnedPdfRegion = {};
}

bool CompanionMonitor::processCapturedFrame(const QImage& frame, bool forceImmediate) {
  if (!m_running || m_paused || frame.isNull()) return false;
  if (m_aiInFlight) {
    emit lockStatusChanged("Ollama Busy (Locked)");
    return false;
  }

  const QVector<double> grid = compute32x32Grid(frame);
  const qint64 now = QDateTime::currentMSecsSinceEpoch();
  double diffRatio = 1.0;
  bool shouldRunAi = forceImmediate || m_prevGrid.isEmpty();

  if (!shouldRunAi && !grid.isEmpty()) {
    diffRatio = calculateGridDifference(grid, m_prevGrid);
    if (diffRatio >= 0.004) m_lastMovementMs = now;
    shouldRunAi = (diffRatio >= m_sensitivityThreshold) || ((now - m_lastAiMs) >= 60000);
  } else if (shouldRunAi) {
    m_lastMovementMs = now;
  }

  const Course* targetCourse = m_store ? m_store->findCourse(m_targetCourseId) : nullptr;

  if (!shouldRunAi) {
    if (targetCourse && targetCourse->type == CourseType::Pdf && diffRatio >= 0.008) {
      m_prevGrid = grid;
      checkPdfProgressAsync(frame);
    }
    if (m_hasResult && m_lastResult.activityType == "EDUCATIONAL_VIDEO") {
      m_staticVideoCount++;
      if (m_staticVideoCount >= 3) {
        m_lastResult.activityType = "INACTIVE";
        m_lastResult.isStudyRelated = false;
        m_lastResult.reason = "Captured screen static / Video playback paused";
        emit classificationUpdated(m_lastResult);
      }
    }
    emit lockStatusChanged(QString("Unchanged (%1% diff - Skipped)").arg(qRound(diffRatio * 100.0)));
    return false;
  }

  m_staticVideoCount = 0;
  m_prevGrid = grid;
  m_lastAiMs = now;
  m_metrics.aiInferenceCount++;

  if (m_ollama) {
    m_aiInFlight = true;
    emit lockStatusChanged("Ollama Analyzing...");
    m_ollama->classifyScreenFrame(frame, targetCourse);
  }

  if (targetCourse && targetCourse->type == CourseType::Pdf) checkPdfProgressAsync(frame);
  else if (targetCourse && targetCourse->type == CourseType::Video) checkVideoProgressAsync(frame);

  return true;
}

void CompanionMonitor::onClockTick() {
  if (!m_running || m_paused) {
    m_lastTickMs = QDateTime::currentMSecsSinceEpoch();
    return;
  }
  const qint64 now = QDateTime::currentMSecsSinceEpoch();
  const qint64 delta = qBound(qint64(1), (now - m_lastTickMs + 500) / 1000, qint64(30));
  m_lastTickMs = now;
  processClockTick(delta);
}

void CompanionMonitor::onSampleTick() {
  sampleNow();
}

void CompanionMonitor::processClockTick(qint64 deltaSec) {
  if (!m_running || m_paused || deltaSec <= 0) return;

  m_metrics.totalElapsedSec += deltaSec;
  m_sessionRecord.totalDurationSec += deltaSec;

  const qint64 now = QDateTime::currentMSecsSinceEpoch();
  if (m_idleTimeoutMs > 0 && m_hasResult && m_lastResult.isStudyRelated && (now - m_lastMovementMs) >= m_idleTimeoutMs) {
    if (m_lastResult.activityType != "INACTIVE") {
      m_lastResult.activityType = "INACTIVE";
      m_lastResult.isStudyRelated = false;
      m_lastResult.reason = "Captured screen idle / frozen past threshold";
      emit classificationUpdated(m_lastResult);
      if (!m_store || m_store->state().settings.memeFocus.triggerOnInactive) {
        emit distractionDetected("Captured Screen Idle Watchdog",
                                 m_lastResult.reason,
                                 m_lastResult.subject,
                                 m_lastResult.topic);
      }
    }
  }

  if (!m_hasResult || m_lastResult.activityType == "UNKNOWN") {
    m_metrics.unknownSec += deltaSec;
    m_sessionRecord.unknownSec += deltaSec;
  } else if (m_lastResult.activityType == "DISTRACTION" || !m_lastResult.isStudyRelated) {
    if (m_lastResult.activityType == "BREAK" || m_lastResult.activityType == "INACTIVE") {
      m_metrics.idleSec += deltaSec;
      if (m_lastResult.activityType == "BREAK") m_sessionRecord.breakSec += deltaSec;
      else m_sessionRecord.unknownSec += deltaSec;
    } else {
      m_metrics.distractionSec += deltaSec;
      m_metrics.idleSec += deltaSec;
      m_sessionRecord.distractionSec += deltaSec;
    }
  } else {
    m_metrics.focusedSec += deltaSec;
    m_sessionRecord.focusedSec += deltaSec;
    if (m_lastResult.activityType == "EDUCATIONAL_VIDEO") {
      m_metrics.videoSec += deltaSec;
      m_sessionRecord.educationalVideoSec += deltaSec;
    } else if (m_lastResult.activityType == "PROBLEM_SOLVING") {
      m_metrics.problemSolvingSec += deltaSec;
      m_sessionRecord.problemSolvingSec += deltaSec;
    } else if (m_lastResult.activityType == "NOTE_TAKING") {
      m_metrics.noteTakingSec += deltaSec;
      m_sessionRecord.noteTakingSec += deltaSec;
    } else if (m_lastResult.activityType == "READING") {
      m_metrics.readingSec += deltaSec;
      m_sessionRecord.readingSec += deltaSec;
    }

    const Course* activeTarget = m_store ? m_store->findCourse(m_targetCourseId) : nullptr;
    if (activeTarget && activeTarget->type == CourseType::Pdf && m_dwellPage >= 1) {
      m_dwellFocusedSec += deltaSec;
      if (m_dwellFocusedSec >= 10) {
        m_verifiedPagesSet.insert(m_dwellPage);
        m_metrics.verifiedPagesDone = m_verifiedPagesSet.size();
      }
    }
  }

  if (m_store) m_store->setLiveMonitorState(true, m_metrics.focusedSec, m_targetCourseId);
  emit metricsUpdated(m_metrics);
}

void CompanionMonitor::applyAiClassification(const ActivityObservation& rawObs) {
  ActivityObservation obs = rawObs;
  const QString combined = QString("%1 %2 %3 %4")
                             .arg(obs.subject, obs.topic, obs.reason, obs.evidence.join(' '))
                             .toLower();
  static const QStringList kSelfCues = {
      "deepstudy", "streampulse", "study companion", "ai study monitor", "memefocus", "active course progress"};
  bool isSelfUi = false;
  for (const QString& kw : kSelfCues) {
    if (combined.contains(kw)) {
      isSelfUi = true;
      obs.activityType = "UNKNOWN";
      obs.isStudyRelated = false;
      obs.reason = "DeepStudy application window ignored";
      break;
    }
  }

  m_hasResult = true;
  m_lastResult = obs;
  if (m_metrics.aiInferenceCount == 0) m_metrics.aiInferenceCount = 1;

  if (!obs.subject.isEmpty() && !m_sessionRecord.subjects.contains(obs.subject)) m_sessionRecord.subjects.append(obs.subject);
  if (!obs.topic.isEmpty() && !m_sessionRecord.topics.contains(obs.topic)) m_sessionRecord.topics.append(obs.topic);
  m_sessionRecord.timeline.prepend(obs);
  if (m_sessionRecord.timeline.size() > 50) m_sessionRecord.timeline.removeLast();

  if (m_store && obs.isStudyRelated && !obs.topic.isEmpty() &&
      obs.topic != "Unverified" && obs.topic != "Active Session") {
    const QString key = obs.topic.toLower().trimmed();
    const QString nowIso = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
    if (!m_store->state().trackedTopics.contains(key)) {
      m_store->state().trackedTopics.insert(key, {QString("top_%1").arg(QDateTime::currentMSecsSinceEpoch()), obs.topic, obs.subject, "STUDIED", 15, nowIso, nowIso});
    } else {
      m_store->state().trackedTopics[key].lastStudied = nowIso;
    }
  }

  emit classificationUpdated(obs);

  const bool triggerMeme = !isSelfUi && (obs.activityType == "DISTRACTION" || !obs.isStudyRelated);
  if (triggerMeme) {
    const bool allowInactive = m_store ? m_store->state().settings.memeFocus.triggerOnInactive : true;
    if (obs.activityType != "INACTIVE" || allowInactive) {
      const QString subj = m_store && m_store->findCourse(m_targetCourseId) ? m_store->findCourse(m_targetCourseId)->title : obs.subject;
      emit distractionDetected("Captured Screen AI Monitor",
                               obs.reason.isEmpty() ? QString("Detected %1").arg(obs.topic) : obs.reason,
                               subj,
                               obs.topic);
    }
  } else if (obs.activityType != "BREAK" && obs.activityType != "UNKNOWN") {
    emit distractionCleared();
  }
}

void CompanionMonitor::processPdfPageDetection(int detectedPage, const QString& confidence, int expectedTotal) {
  if (detectedPage < 1 || (expectedTotal > 0 && detectedPage > expectedTotal)) return;

  m_pdfPageHistory.append(detectedPage);
  if (m_pdfPageHistory.size() > 2) m_pdfPageHistory.removeFirst();

  if (m_pdfPageHistory.size() < 2 || m_pdfPageHistory[0] != m_pdfPageHistory[1]) return;
  if (confidence != "high" && confidence != "medium") return;

  Course* c = m_store ? m_store->findCourse(m_targetCourseId) : nullptr;
  const int curPage = c ? c->currentPage : m_metrics.confirmedPage;

  if (detectedPage == curPage) {
    if (m_dwellPage != detectedPage) {
      m_dwellPage = detectedPage;
      m_dwellFocusedSec = 0;
    }
    return;
  }

  const int jumpDistance = curPage > 0 ? std::abs(detectedPage - curPage) : 0;
  if (curPage > 0 && jumpDistance > 5) {
    m_metrics.pendingJumpPage = detectedPage;
    emit metricsUpdated(m_metrics);
    emit pdfJumpConfirmationNeeded(detectedPage);
    return;
  }

  m_metrics.pendingJumpPage = 0;
  m_metrics.confirmedPage = detectedPage;
  m_dwellPage = detectedPage;
  m_dwellFocusedSec = 0;

  bool newChapter = false;
  if (c && c->type == CourseType::Pdf) {
    c->currentPage = qBound(1, detectedPage, qMax(1, c->totalPages));
    c->lastUpdated = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
    for (auto& t : c->tasks) {
      if (t.pageNumber > 0 && t.pageNumber <= c->currentPage && !t.completed) {
        t.completed = true;
        t.completedAt = c->lastUpdated;
        newChapter = true;
      }
    }
    m_store->saveLocal();
    const int tot = qMax(1, c->totalPages);
    const int pct = qRound((static_cast<double>(c->currentPage) / tot) * 100.0);
    emit pdfProgressUpdated(c->currentPage, tot, m_verifiedPagesSet.size(),
                            QString("%1: Page %2/%3 (%4%)%5").arg(c->title).arg(c->currentPage).arg(tot).arg(pct).arg(newChapter ? " • Milestone!" : ""));
  }
  emit metricsUpdated(m_metrics);
}

void CompanionMonitor::checkPdfProgressAsync(const QImage& frame) {
  if (m_ocrInFlight || frame.isNull()) return;
  if (m_hasResult && (m_lastResult.activityType == "DISTRACTION" || !m_lastResult.isStudyRelated)) return;

  const Course* c = m_store ? m_store->findCourse(m_targetCourseId) : nullptr;
  if (!c || c->type != CourseType::Pdf) return;
  const int expectedTotal = qMax(1, c->totalPages);

  m_ocrInFlight = true;
  const QRectF pinned = m_pinnedPdfRegion;
  auto* watcher = new QFutureWatcher<PdfPageParseResult>(this);
  connect(watcher, &QFutureWatcher<PdfPageParseResult>::finished, this, [this, watcher, expectedTotal]() {
    watcher->deleteLater();
    m_ocrInFlight = false;
    const PdfPageParseResult res = watcher->result();
    if (res.valid()) {
      processPdfPageDetection(res.pageNumber, res.confidence, expectedTotal);
    }
  });

  watcher->setFuture(QtConcurrent::run([frame, pinned, expectedTotal]() -> PdfPageParseResult {
    QList<QRect> strips;
    if (pinned.isValid() && !pinned.isEmpty()) {
      strips << QRect(qRound(pinned.x() * frame.width()), qRound(pinned.y() * frame.height()),
                      qMax(20, qRound(pinned.width() * frame.width())), qMax(14, qRound(pinned.height() * frame.height())));
    } else {
      const int topH = qMax(18, qRound(frame.height() * 0.09));
      const int botH = qMax(18, qRound(frame.height() * 0.08));
      strips << QRect(0, 0, frame.width(), topH)
             << QRect(0, qMax(0, frame.height() - botH), frame.width(), botH);
    }

    PdfPageParseResult best;
    for (const QRect& s : strips) {
      const double lum = regionAverageLuminance(frame, s);
      const auto firstMode = lum < 120.0 ? PreprocessMode::InvertContrast : PreprocessMode::Contrast;
      const auto secondMode = lum < 120.0 ? PreprocessMode::Contrast : PreprocessMode::InvertContrast;
      for (auto mode : {firstMode, secondMode}) {
        const QImage prep = preprocessCrop(frame, s, 3.5, mode);
        const OcrScanResult r = NativeOcrEngine::instance().recognizePdfCrop(prep, expectedTotal);
        if (r.pageInfo.valid()) {
          best = r.pageInfo;
          if (best.confidence == "high" && best.totalPages == expectedTotal) return best;
        }
      }
    }
    return best;
  }));
}

void CompanionMonitor::checkVideoProgressAsync(const QImage& frame) {
  if (m_ocrInFlight || frame.isNull()) return;
  if (!m_hasResult || m_lastResult.activityType != "EDUCATIONAL_VIDEO") return;

  const Course* c = m_store ? m_store->findCourse(m_targetCourseId) : nullptr;
  if (!c || c->type != CourseType::Video) return;

  m_ocrInFlight = true;
  auto* watcher = new QFutureWatcher<qint64>(this);
  connect(watcher, &QFutureWatcher<qint64>::finished, this, [this, watcher]() {
    watcher->deleteLater();
    m_ocrInFlight = false;
    const qint64 detectedSec = watcher->result();
    if (detectedSec <= 0 || !m_store) return;
    Course* course = m_store->findCourse(m_targetCourseId);
    if (!course || course->type != CourseType::Video) return;
    const qint64 maxDur = course->totalDurationSeconds > 0 ? course->totalDurationSeconds : 86400;
    if (detectedSec <= course->currentProgressSeconds || detectedSec > maxDur + 60) return;
    if (detectedSec - course->currentProgressSeconds > 3600) return;

    course->currentProgressSeconds = qMin(maxDur, detectedSec);
    course->lastUpdated = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
    for (auto& t : course->tasks) {
      if (t.timestampSeconds <= detectedSec && !t.completed) {
        t.completed = true;
        t.completedAt = course->lastUpdated;
      }
    }
    m_store->saveLocal();
    emit m_store->dataChanged();
  });

  watcher->setFuture(QtConcurrent::run([frame]() -> qint64 {
    const int barH = qMax(18, qRound(frame.height() * 0.18));
    const QRect rect(0, qMax(0, frame.height() - barH), frame.width() / 2, barH);
    if (regionAverageLuminance(frame, rect) > 135.0) return 0;
    const QImage prep = preprocessCrop(frame, rect, 3.2, PreprocessMode::Binary);
    const OcrScanResult r = NativeOcrEngine::instance().recognizeVideoCrop(prep);
    if (!r.isSpreadsheet && !r.currentTimestamp.isEmpty()) {
      return parseTimestamp(r.currentTimestamp);
    }
    return 0;
  }));
}

} // namespace deepstudy
