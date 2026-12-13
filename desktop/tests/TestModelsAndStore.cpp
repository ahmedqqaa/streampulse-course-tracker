#include "core/DataStore.h"
#include "core/FormatUtils.h"
#include "core/GamificationEngine.h"
#include "core/Models.h"
#include "core/StudyTimer.h"
#include <QFile>
#include <QJsonDocument>
#include <QTemporaryDir>
#include <QtTest>

using namespace deepstudy;

class TestModelsAndStore : public QObject {
  Q_OBJECT

private slots:
  void testParseUserProgressFixtureRoundtrip() {
    static const char* kSampleJson = R"JSON({
      "activeCourseId": "course_vid_1",
      "courses": [
        {
          "id": "course_vid_1",
          "type": "video",
          "title": "Data Analytics - Full Course",
          "platform": "VLC / YouTube",
          "totalDurationSeconds": 39583,
          "currentProgressSeconds": 12848,
          "tasks": [
            { "id": "t1", "timeStr": "0:00:00", "title": "Welcome", "timestampSeconds": 0, "completed": true }
          ]
        },
        {
          "id": "course_pdf_2",
          "type": "pdf",
          "title": "Mining Engineering Handbook",
          "platform": "PDF Document",
          "totalPages": 85,
          "currentPage": 14,
          "tasks": [
            { "id": "p1", "title": "Chapter 1", "pageNumber": 1, "completed": true },
            { "id": "p2", "title": "Chapter 2", "pageNumber": 28, "completed": false }
          ]
        }
      ],
      "dailyLogs": {
        "2026-12-01": {
          "date": "2026-12-01",
          "totalSeconds": 3600,
          "sessions": []
        }
      }
    })JSON";

    const QString customPath = qEnvironmentVariable("DEEPSTUDY_FIXTURE_JSON");
    QByteArray raw = QByteArray(kSampleJson);
    if (!customPath.isEmpty() && QFile::exists(customPath)) {
      QFile f(customPath);
      QVERIFY(f.open(QIODevice::ReadOnly));
      raw = f.readAll();
    }

    const QJsonDocument doc = QJsonDocument::fromJson(raw);
    QVERIFY(doc.isObject());

    const AppState loaded = AppState::fromJson(doc.object());
    QVERIFY(loaded.courses.size() >= 2);
    QCOMPARE(loaded.courses.first().currentProgressSeconds, qint64(12848));
    QCOMPARE(loaded.courses.first().totalDurationSeconds, qint64(39583));
    QCOMPARE(loaded.courses[1].type, CourseType::Pdf);
    QCOMPARE(loaded.courses[1].totalPages, 85);
    QCOMPARE(loaded.courses[1].currentPage, 14);
    QVERIFY(!loaded.dailyLogs.isEmpty());

    // Roundtrip serialization preserves course counts, PDF bookmark, & progress
    const AppState roundtrip = AppState::fromJson(loaded.toJson());
    QCOMPARE(roundtrip.courses.size(), loaded.courses.size());
    QCOMPARE(roundtrip.dailyLogs.size(), loaded.dailyLogs.size());
    QCOMPARE(roundtrip.courses.first().title, loaded.courses.first().title);
    QCOMPARE(roundtrip.courses.first().currentProgressSeconds, loaded.courses.first().currentProgressSeconds);
    QCOMPARE(roundtrip.courses[1].currentPage, 14);
  }

  void testNonDestructiveStateMergeAndLogging() {
    AppState serverState = AppState::createCleanDefault("Alice");
    DailyLog oldLog;
    oldLog.date = "2026-12-01";
    oldLog.totalSeconds = 3600;
    serverState.dailyLogs.insert(oldLog.date, oldLog);

    Course serverPdf;
    serverPdf.id = "pdf_1";
    serverPdf.type = CourseType::Pdf;
    serverPdf.title = "Linear Algebra";
    serverPdf.totalPages = 200;
    serverPdf.currentPage = 40;
    serverPdf.manualEditAt = 2000;
    serverState.courses.append(serverPdf);

    AppState staleIncoming = AppState::createCleanDefault("Alice");
    Course olderPdf = serverPdf;
    olderPdf.currentPage = 12;
    olderPdf.manualEditAt = 1000;
    staleIncoming.courses.append(olderPdf);

    const AppState merged = DataStore::mergeStatesSafely(serverState, staleIncoming);
    QVERIFY(merged.dailyLogs.contains("2026-12-01"));
    QCOMPARE(merged.dailyLogs["2026-12-01"].totalSeconds, qint64(3600));

    bool foundPdf = false;
    for (const auto& c : merged.courses) {
      if (c.id == "pdf_1") {
        foundPdf = true;
        QCOMPARE(c.currentPage, 40);
      }
    }
    QVERIFY(foundPdf);

    // Local logging creates dailyLog entry & awards XP
    QTemporaryDir tmp;
    DataStore store;
    store.setCustomStorageDir(tmp.path());
    store.loadLocal();
    const QString activeId = store.state().activeCourseId;
    store.logStudySession(activeId, 600, "manual", "video", 0, -1, "Test log");
    QCOMPARE(store.todayStudySeconds(), qint64(600));
    QVERIFY(store.state().gamification.xp > 0);
  }

  void testGamificationAndStudyTimer() {
    AppState st = AppState::createCleanDefault("Tester");
    QVERIFY(st.gamification.xp == 0);
    const QStringList notes = GamificationEngine::awardXp(st, 220, "Deep work block");
    QVERIFY(!notes.isEmpty());
    QVERIFY(st.gamification.level >= 2);
    QCOMPARE(st.gamification.xp, 220);

    // Redeem a reward costing 100 XP
    QVERIFY(!st.rewards.isEmpty());
    QString outMsg;
    const QString rid = st.rewards.first().id;
    const int cost = st.rewards.first().costXp;
    if (st.gamification.xp >= cost) {
      QVERIFY(GamificationEngine::redeemReward(st, rid, outMsg));
      QCOMPARE(st.gamification.xp, 220 - cost);
    }

    StudyTimer timer;
    timer.setMode(StudyTimer::Mode::Pomodoro, 25, 5);
    QCOMPARE(timer.displaySeconds(), qint64(1500));
    timer.toggle();
    QVERIFY(timer.isRunning());
    QTest::qWait(1100);
    QVERIFY(timer.focusSecondsElapsed() >= 1);
    timer.reset();
    QVERIFY(!timer.isRunning());
    QCOMPARE(timer.focusSecondsElapsed(), qint64(0));
  }
};

QTEST_MAIN(TestModelsAndStore)
#include "TestModelsAndStore.moc"
