#pragma once

#include "ai/OllamaClient.h"
#include "core/Models.h"
#include <QImage>
#include <QObject>
#include <QRectF>
#include <QSet>
#include <QTimer>

namespace deepstudy {

struct MonitorMetrics {
  qint64 totalElapsedSec = 0;
  qint64 focusedSec = 0;
  qint64 idleSec = 0;
  qint64 distractionSec = 0;
  qint64 unknownSec = 0;
  qint64 videoSec = 0;
  qint64 problemSolvingSec = 0;
  qint64 readingSec = 0;
  qint64 noteTakingSec = 0;
  int aiInferenceCount = 0;
  int confirmedPage = 0;
  int verifiedPagesDone = 0;
  int pendingJumpPage = 0;

  bool hasVerifiedEfficiency() const {
    return aiInferenceCount > 0 && (focusedSec + idleSec + unknownSec) > 0;
  }

  int efficiencyPercent() const {
    const qint64 denom = focusedSec + idleSec + unknownSec;
    if (aiInferenceCount <= 0 || denom <= 0) return -1;
    return qBound(0, static_cast<int>((focusedSec * 100 + denom / 2) / denom), 100);
  }
};

class DataStore;

class CompanionMonitor : public QObject {
  Q_OBJECT

public:
  explicit CompanionMonitor(DataStore* store, OllamaClient* ollama, QObject* parent = nullptr);

  void startSession(const QString& targetCourseId, int screenIndex = 0, int intervalSec = 12,
                    double sensitivityThreshold = 0.05, qint64 staticIdleTimeoutMs = 120000);
  void stopSession();
  void togglePause();
  void sampleNow();

  bool isRunning() const { return m_running; }
  bool isPaused() const { return m_paused; }
  QString targetCourseId() const { return m_targetCourseId; }
  const MonitorMetrics& metrics() const { return m_metrics; }
  const ActivityObservation& lastResult() const { return m_lastResult; }
  const CompanionSessionRecord& currentSessionRecord() const { return m_sessionRecord; }

  void confirmPendingPdfJump();
  void setPinnedPdfRegion(const QRectF& normalizedRect);
  void clearPinnedPdfRegion();

  // Direct unit-testable state machine methods (also called by timers)
  bool processCapturedFrame(const QImage& frame, bool forceImmediate = false);
  void processClockTick(qint64 deltaSec = 1);
  void applyAiClassification(const ActivityObservation& obs);
  void processPdfPageDetection(int detectedPage, const QString& confidence, int expectedTotal);

signals:
  void runningChanged(bool running, bool paused);
  void previewUpdated(const QImage& preview);
  void lockStatusChanged(const QString& badgeText);
  void metricsUpdated(const MonitorMetrics& metrics);
  void classificationUpdated(const ActivityObservation& obs);
  void distractionDetected(const QString& source, const QString& reason, const QString& subject, const QString& topic);
  void distractionCleared();
  void pdfJumpConfirmationNeeded(int candidatePage);
  void pdfProgressUpdated(int newPage, int totalPages, int verifiedPagesDone, const QString& toastMsg);
  void sessionFinished(const CompanionSessionRecord& record, const QStringList& topicsForRecall);

private slots:
  void onClockTick();
  void onSampleTick();

private:
  void checkPdfProgressAsync(const QImage& frame);
  void checkVideoProgressAsync(const QImage& frame);

  DataStore* m_store = nullptr;
  OllamaClient* m_ollama = nullptr;
  QTimer m_clockTimer;
  QTimer m_sampleTimer;

  bool m_running = false;
  bool m_paused = false;
  bool m_aiInFlight = false;
  bool m_ocrInFlight = false;
  bool m_hasResult = false;

  QString m_targetCourseId;
  int m_screenIndex = 0;
  int m_intervalSec = 12;
  double m_sensitivityThreshold = 0.05;
  qint64 m_idleTimeoutMs = 120000;
  qint64 m_lastTickMs = 0;
  qint64 m_lastAiMs = 0;
  qint64 m_lastMovementMs = 0;
  int m_staticVideoCount = 0;

  QVector<double> m_prevGrid;
  QRectF m_pinnedPdfRegion;
  QList<int> m_pdfPageHistory;
  int m_dwellPage = 0;
  qint64 m_dwellFocusedSec = 0;
  QSet<int> m_verifiedPagesSet;

  MonitorMetrics m_metrics;
  ActivityObservation m_lastResult;
  CompanionSessionRecord m_sessionRecord;
};

} // namespace deepstudy
