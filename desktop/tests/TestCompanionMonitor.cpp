#include "ai/CompanionMonitor.h"
#include "ai/OllamaClient.h"
#include "core/DataStore.h"
#include <QPainter>
#include <QSignalSpy>
#include <QTemporaryDir>
#include <QtTest>

using namespace deepstudy;

class TestCompanionMonitor : public QObject {
  Q_OBJECT

private:
  static Course makePdfCourse() {
    Course c;
    c.id = "pdf_mining_test";
    c.type = CourseType::Pdf;
    c.title = "Underground Mining";
    c.totalPages = 85;
    c.currentPage = 10;
    return c;
  }

  static QImage solidColorFrame(const QColor& col) {
    QImage img(256, 256, QImage::Format_RGB32);
    img.fill(col);
    return img;
  }

private slots:
  void testUnknownBeforeFirstCheckNeverFakes100() {
    QTemporaryDir tmp;
    DataStore store;
    store.setCustomStorageDir(tmp.path());
    store.state().courses.clear();
    store.state().courses.append(makePdfCourse());
    store.state().activeCourseId = "pdf_mining_test";

    OllamaClient ollama;
    CompanionMonitor mon(&store, &ollama);
    mon.startSession("pdf_mining_test", 0, 12, 0.05, 120000);
    mon.processClockTick(5);

    QCOMPARE(mon.metrics().totalElapsedSec, qint64(5));
    QCOMPARE(mon.metrics().unknownSec, qint64(5));
    QCOMPARE(mon.metrics().focusedSec, qint64(0));
    QCOMPARE(mon.metrics().efficiencyPercent(), -1);
    QVERIFY(!mon.metrics().hasVerifiedEfficiency());

    mon.stopSession();
  }

  void testSelfUiBlockedAndDistractionSignals() {
    QTemporaryDir tmp;
    DataStore store;
    store.setCustomStorageDir(tmp.path());
    store.state().courses.append(makePdfCourse());
    store.state().activeCourseId = "pdf_mining_test";

    OllamaClient ollama;
    CompanionMonitor mon(&store, &ollama);
    QSignalSpy distractSpy(&mon, &CompanionMonitor::distractionDetected);
    QSignalSpy clearedSpy(&mon, &CompanionMonitor::distractionCleared);

    mon.startSession("pdf_mining_test", 0, 12, 0.05, 120000);

    // Self-UI must never inflate focus time
    ActivityObservation selfObs;
    selfObs.activityType = "READING";
    selfObs.subject = "DeepStudy Companion Hub";
    selfObs.topic = "Monitoring Dashboard";
    selfObs.isStudyRelated = true;
    mon.applyAiClassification(selfObs);
    mon.processClockTick(4);
    QCOMPARE(mon.metrics().focusedSec, qint64(0));
    QCOMPARE(distractSpy.count(), 0);

    // Distraction detected on captured screen
    ActivityObservation badObs;
    badObs.activityType = "DISTRACTION";
    badObs.subject = "Reddit / Social Feed";
    badObs.topic = "Memes";
    badObs.isStudyRelated = false;
    mon.applyAiClassification(badObs);
    QCOMPARE(distractSpy.count(), 1);
    QCOMPARE(distractSpy.takeFirst().at(0).toString(), QString("Captured Screen AI Monitor"));

    // Study resumes -> distractionCleared + focus counter increases
    ActivityObservation goodObs;
    goodObs.activityType = "PROBLEM_SOLVING";
    goodObs.subject = "Rock Mechanics";
    goodObs.topic = "Pillar Design";
    goodObs.isStudyRelated = true;
    goodObs.confidence = 0.92;
    mon.applyAiClassification(goodObs);
    QCOMPARE(clearedSpy.count(), 1);

    mon.processClockTick(10);
    QCOMPARE(mon.metrics().focusedSec, qint64(10));
    QCOMPARE(mon.metrics().problemSolvingSec, qint64(10));
    QVERIFY(mon.metrics().efficiencyPercent() > 0);

    mon.stopSession();
  }

  void testStaticIdleScreenTriggersWithoutWebcam() {
    QTemporaryDir tmp;
    DataStore store;
    store.setCustomStorageDir(tmp.path());
    store.state().courses.append(makePdfCourse());
    store.state().activeCourseId = "pdf_mining_test";

    OllamaClient ollama;
    CompanionMonitor mon(&store, &ollama);
    QSignalSpy distractSpy(&mon, &CompanionMonitor::distractionDetected);
    QSignalSpy clearedSpy(&mon, &CompanionMonitor::distractionCleared);

    // 150ms static-screen timeout for fast deterministic test
    mon.startSession("pdf_mining_test", 0, 12, 0.05, 150);

    ActivityObservation studyObs;
    studyObs.activityType = "READING";
    studyObs.subject = "Underground Mining";
    studyObs.topic = "Stoping";
    studyObs.isStudyRelated = true;
    mon.applyAiClassification(studyObs);

    const QImage frameA = solidColorFrame(QColor("#1e293b"));
    mon.processCapturedFrame(frameA, false);
    QCOMPARE(distractSpy.count(), 0);

    QTest::qWait(220);
    mon.processCapturedFrame(frameA, false);
    mon.processClockTick(1);
    QCOMPARE(distractSpy.count(), 1);
    QCOMPARE(distractSpy.takeFirst().at(0).toString(), QString("Captured Screen Idle Watchdog"));

    // Screen changes significantly -> movement resets and AI focus clears idle
    QImage frameB = solidColorFrame(QColor("#e2e8f0"));
    QPainter p(&frameB);
    p.fillRect(0, 0, 128, 128, QColor("#0f172a"));
    mon.processCapturedFrame(frameB, false);
    mon.applyAiClassification(studyObs);
    QCOMPARE(clearedSpy.count(), 2);

    mon.stopSession();
  }

  void testPdfTwoFrameStabilityJumpGateAndDwell() {
    QTemporaryDir tmp;
    DataStore store;
    store.setCustomStorageDir(tmp.path());
    store.state().courses.clear();
    store.state().courses.append(makePdfCourse()); // starts at page 10 / 85
    store.state().activeCourseId = "pdf_mining_test";

    OllamaClient ollama;
    CompanionMonitor mon(&store, &ollama);
    QSignalSpy jumpSpy(&mon, &CompanionMonitor::pdfJumpConfirmationNeeded);
    mon.startSession("pdf_mining_test", 0, 12, 0.05, 120000);

    QCOMPARE(mon.metrics().confirmedPage, 10);

    ActivityObservation readObs;
    readObs.activityType = "READING";
    readObs.subject = "Underground Mining";
    readObs.topic = "Room and Pillar";
    readObs.isStudyRelated = true;
    mon.applyAiClassification(readObs);

    // Dwell 12 seconds on page 10 while AI confirms active reading (>= 10s dwell rule)
    mon.processClockTick(12);
    QCOMPARE(mon.metrics().verifiedPagesDone, 1);

    // Single frame detection of page 11 must wait for 2nd consecutive frame
    mon.processPdfPageDetection(11, "high", 85);
    QCOMPARE(mon.metrics().confirmedPage, 10);

    // Second consecutive frame confirms page 11
    mon.processPdfPageDetection(11, "high", 85);
    QCOMPARE(mon.metrics().confirmedPage, 11);
    QCOMPARE(mon.metrics().verifiedPagesDone, 1);

    // Huge jump > 5 pages across 2 consecutive frames triggers confirmation gate instead of auto-writing
    mon.processPdfPageDetection(45, "high", 85);
    QCOMPARE(mon.metrics().confirmedPage, 11);
    QCOMPARE(mon.metrics().pendingJumpPage, 0);
    mon.processPdfPageDetection(45, "high", 85);
    QCOMPARE(mon.metrics().confirmedPage, 11);
    QCOMPARE(mon.metrics().pendingJumpPage, 45);
    QCOMPARE(jumpSpy.count(), 1);

    mon.confirmPendingPdfJump();
    QCOMPARE(mon.metrics().confirmedPage, 45);
    QCOMPARE(mon.metrics().pendingJumpPage, 0);

    mon.stopSession();
  }
};

QTEST_MAIN(TestCompanionMonitor)
#include "TestCompanionMonitor.moc"
