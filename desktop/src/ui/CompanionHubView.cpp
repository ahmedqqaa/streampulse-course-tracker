#include "ui/CompanionHubView.h"
#include "ai/ScreenCaptureService.h"
#include "core/DataStore.h"
#include "core/FormatUtils.h"
#include "core/GamificationEngine.h"
#include <QHBoxLayout>
#include <QSplitter>

namespace deepstudy {

static QLabel* makeStatValueLabel() {
  auto* lbl = new QLabel("--");
  lbl->setStyleSheet("font-size: 20px; font-weight: 800; color: #ffffff;");
  return lbl;
}

static QFrame* wrapStatTile(const QString& title, QLabel* valLbl, const QString& accentHex) {
  auto* tile = new QFrame;
  tile->setProperty("card", true);
  tile->setStyleSheet(QString("QFrame { background:#090e1c; border:1px solid #1e293b; border-left:3px solid %1; border-radius:10px; }").arg(accentHex));
  auto* lay = new QVBoxLayout(tile);
  lay->setContentsMargins(10, 8, 10, 8);
  auto* t = new QLabel(title);
  t->setProperty("muted", true);
  t->setStyleSheet("font-size: 11px; font-weight: 700;");
  lay->addWidget(t);
  lay->addWidget(valLbl);
  return tile;
}

CompanionHubView::CompanionHubView(DataStore* store, OllamaClient* ollama, CompanionMonitor* monitor, QWidget* parent)
  : QWidget(parent), m_store(store), m_ollama(ollama), m_monitor(monitor) {
  auto* root = new QVBoxLayout(this);
  root->setContentsMargins(12, 12, 12, 12);
  root->setSpacing(10);

  // TOP CONTROL BAR
  auto* ctrlCard = new QFrame;
  ctrlCard->setProperty("card", true);
  auto* ctrlLay = new QHBoxLayout(ctrlCard);
  ctrlLay->setContentsMargins(12, 10, 12, 10);

  m_screenCombo = new QComboBox;
  m_screenCombo->setMinimumWidth(160);
  auto* refreshScrBtn = new QPushButton("Refresh Screens");
  connect(refreshScrBtn, &QPushButton::clicked, this, &CompanionHubView::refreshScreens);

  m_courseCombo = new QComboBox;
  m_courseCombo->setMinimumWidth(180);

  m_intervalCombo = new QComboBox;
  m_intervalCombo->addItem("Every 8s", 8);
  m_intervalCombo->addItem("Every 12s", 12);
  m_intervalCombo->addItem("Every 20s", 20);
  m_intervalCombo->addItem("Every 30s", 30);
  m_intervalCombo->setCurrentIndex(1);

  m_idleCombo = new QComboBox;
  m_idleCombo->addItem("Idle Meme: 1 min", 60000);
  m_idleCombo->addItem("Idle Meme: 2 min", 120000);
  m_idleCombo->addItem("Idle Meme: 3 min", 180000);
  m_idleCombo->addItem("Idle Meme: Off", 0);
  m_idleCombo->setCurrentIndex(1);

  m_startBtn = new QPushButton("Start Monitoring");
  m_startBtn->setProperty("accent", "emerald");
  m_pauseBtn = new QPushButton("Pause");
  m_pauseBtn->setEnabled(false);
  m_evalNowBtn = new QPushButton("Evaluate Now");
  m_evalNowBtn->setProperty("accent", "cyan");
  m_evalNowBtn->setEnabled(false);
  m_stopBtn = new QPushButton("Stop Session");
  m_stopBtn->setProperty("accent", "rose");
  m_stopBtn->setEnabled(false);

  connect(m_startBtn, &QPushButton::clicked, this, &CompanionHubView::onStartClicked);
  connect(m_pauseBtn, &QPushButton::clicked, m_monitor, &CompanionMonitor::togglePause);
  connect(m_evalNowBtn, &QPushButton::clicked, m_monitor, &CompanionMonitor::sampleNow);
  connect(m_stopBtn, &QPushButton::clicked, this, &CompanionHubView::onStopClicked);

  ctrlLay->addWidget(new QLabel("Screen:"));
  ctrlLay->addWidget(m_screenCombo);
  ctrlLay->addWidget(refreshScrBtn);
  ctrlLay->addWidget(new QLabel("Target:"));
  ctrlLay->addWidget(m_courseCombo);
  ctrlLay->addWidget(m_intervalCombo);
  ctrlLay->addWidget(m_idleCombo);
  ctrlLay->addStretch();
  ctrlLay->addWidget(m_startBtn);
  ctrlLay->addWidget(m_pauseBtn);
  ctrlLay->addWidget(m_evalNowBtn);
  ctrlLay->addWidget(m_stopBtn);
  root->addWidget(ctrlCard);

  // LIVE PREVIEW + TELEMETRY GRID
  auto* topSplit = new QSplitter(Qt::Horizontal);

  auto* previewCard = new QFrame;
  previewCard->setProperty("card", true);
  previewCard->setMinimumWidth(330);
  auto* prevLay = new QVBoxLayout(previewCard);
  prevLay->setContentsMargins(12, 10, 12, 10);
  m_previewLbl = new QLabel("Screen Capture Preview\n(Click Start Monitoring)");
  m_previewLbl->setAlignment(Qt::AlignCenter);
  m_previewLbl->setMinimumHeight(175);
  m_previewLbl->setStyleSheet("background:#050811; border:1px solid #1e293b; border-radius:8px; color:#64748b;");
  m_lockBadgeLbl = new QLabel("Idle — waiting to monitor");
  m_lockBadgeLbl->setStyleSheet("color:#38bdf8; font-weight:700;");
  prevLay->addWidget(m_previewLbl, 1);
  prevLay->addWidget(m_lockBadgeLbl);
  topSplit->addWidget(previewCard);

  auto* telemetryCard = new QFrame;
  telemetryCard->setProperty("card", true);
  auto* telLay = new QVBoxLayout(telemetryCard);
  telLay->setContentsMargins(12, 10, 12, 10);

  auto* statsGrid = new QGridLayout;
  m_valTotalLbl = makeStatValueLabel();
  m_valFocusLbl = makeStatValueLabel();
  m_valVideoLbl = makeStatValueLabel();
  m_valProblemLbl = makeStatValueLabel();
  m_valDistractLbl = makeStatValueLabel();
  m_valEffLbl = makeStatValueLabel();
  m_valTotalLbl->setText("00:00:00");
  m_valFocusLbl->setText("00:00:00");
  m_valVideoLbl->setText("00:00:00");
  m_valProblemLbl->setText("00:00:00");
  m_valDistractLbl->setText("00:00:00");
  m_valEffLbl->setText("--%");

  statsGrid->addWidget(wrapStatTile("TOTAL SESSION", m_valTotalLbl, "#6366f1"), 0, 0);
  statsGrid->addWidget(wrapStatTile("VERIFIED FOCUS", m_valFocusLbl, "#10b981"), 0, 1);
  statsGrid->addWidget(wrapStatTile("VIDEO / LECTURE", m_valVideoLbl, "#06b6d4"), 0, 2);
  statsGrid->addWidget(wrapStatTile("PROBLEM SOLVING", m_valProblemLbl, "#8b5cf6"), 1, 0);
  statsGrid->addWidget(wrapStatTile("DISTRACTION", m_valDistractLbl, "#f43f5e"), 1, 1);
  statsGrid->addWidget(wrapStatTile("AI FOCUS EFFICIENCY", m_valEffLbl, "#f59e0b"), 1, 2);
  telLay->addLayout(statsGrid);

  m_pdfStatusLbl = new QLabel("PDF Auto-Tracker: Ready (requires 2 consecutive frames or jump confirmation)");
  m_pdfStatusLbl->setProperty("muted", true);
  telLay->addWidget(m_pdfStatusLbl);

  m_jumpBanner = new QFrame;
  m_jumpBanner->setStyleSheet("background:#422006; border:1px solid #f59e0b; border-radius:8px;");
  m_jumpBanner->setVisible(false);
  auto* jLay = new QHBoxLayout(m_jumpBanner);
  jLay->setContentsMargins(10, 6, 10, 6);
  m_jumpBannerLbl = new QLabel("Page jump detected");
  m_jumpBannerLbl->setStyleSheet("color:#fef3c7; font-weight:700;");
  m_jumpConfirmBtn = new QPushButton("Confirm Jump");
  m_jumpConfirmBtn->setProperty("accent", "emerald");
  connect(m_jumpConfirmBtn, &QPushButton::clicked, this, [this]() {
    m_monitor->confirmPendingPdfJump();
    m_jumpBanner->setVisible(false);
  });
  jLay->addWidget(m_jumpBannerLbl, 1);
  jLay->addWidget(m_jumpConfirmBtn);
  telLay->addWidget(m_jumpBanner);

  topSplit->addWidget(telemetryCard);
  topSplit->setStretchFactor(0, 4);
  topSplit->setStretchFactor(1, 6);
  root->addWidget(topSplit);

  // SUB-TABS: Timeline | Knowledge & Active Recall | Analytics | Coach & Rewards
  m_subTabs = new QTabWidget;

  // 1) Timeline
  auto* timelineTab = new QWidget;
  auto* tlLay = new QVBoxLayout(timelineTab);
  m_timelineList = new QListWidget;
  m_timelineList->setStyleSheet("background:#090e1c; border:1px solid #1e293b; border-radius:10px;");
  tlLay->addWidget(m_timelineList);
  m_subTabs->addTab(timelineTab, "Live Timeline");

  // 2) Knowledge Matrix & Active Recall
  auto* recallTab = new QWidget;
  auto* recSplit = new QSplitter(Qt::Horizontal, recallTab);

  auto* leftTopicW = new QWidget;
  auto* ltLay = new QVBoxLayout(leftTopicW);
  auto* filterRow = new QHBoxLayout;
  m_topicFilterCombo = new QComboBox;
  m_topicFilterCombo->addItems({"All Topics", "STUDIED", "MASTERED"});
  connect(m_topicFilterCombo, &QComboBox::currentIndexChanged, this, &CompanionHubView::rebuildKnowledgeAndGamification);
  auto* quizBtn = new QPushButton("Generate 3-Q Recall Quiz");
  quizBtn->setProperty("primary", true);
  connect(quizBtn, &QPushButton::clicked, this, &CompanionHubView::onGenerateQuizClicked);
  filterRow->addWidget(m_topicFilterCombo);
  filterRow->addWidget(quizBtn);
  ltLay->addLayout(filterRow);
  m_topicsList = new QListWidget;
  m_topicsList->setStyleSheet("background:#090e1c; border:1px solid #1e293b; border-radius:8px;");
  ltLay->addWidget(m_topicsList, 1);

  auto* rightQuizW = new QWidget;
  auto* rqLay = new QVBoxLayout(rightQuizW);
  m_quizStatusLbl = new QLabel("Finish a study session or click Generate Quiz to test active recall via Ollama.");
  m_quizStatusLbl->setWordWrap(true);
  m_quizStatusLbl->setProperty("muted", true);
  rqLay->addWidget(m_quizStatusLbl);
  m_quizBoxLay = new QVBoxLayout;
  rqLay->addLayout(m_quizBoxLay, 1);
  m_submitQuizBtn = new QPushButton("Submit Answers for Grading");
  m_submitQuizBtn->setProperty("accent", "emerald");
  m_submitQuizBtn->setVisible(false);
  connect(m_submitQuizBtn, &QPushButton::clicked, this, &CompanionHubView::onSubmitQuizClicked);
  rqLay->addWidget(m_submitQuizBtn);
  m_evalFeedbackLbl = new QLabel;
  m_evalFeedbackLbl->setWordWrap(true);
  rqLay->addWidget(m_evalFeedbackLbl);

  recSplit->addWidget(leftTopicW);
  recSplit->addWidget(rightQuizW);
  auto* recWrapLay = new QVBoxLayout(recallTab);
  recWrapLay->addWidget(recSplit);
  m_subTabs->addTab(recallTab, "Knowledge Matrix & Recall");

  // 3) Analytics
  auto* anaTab = new QWidget;
  auto* anaLay = new QVBoxLayout(anaTab);
  m_analyticsSummaryLbl = new QLabel("No AI study sessions recorded yet.");
  m_analyticsSummaryLbl->setWordWrap(true);
  m_activeBar = new QProgressBar;
  m_passiveBar = new QProgressBar;
  m_distractBar = new QProgressBar;
  m_pastSessionsList = new QListWidget;
  m_pastSessionsList->setStyleSheet("background:#090e1c; border:1px solid #1e293b; border-radius:8px;");
  anaLay->addWidget(m_analyticsSummaryLbl);
  anaLay->addWidget(new QLabel("Active Problem-Solving / Reading Share:"));
  anaLay->addWidget(m_activeBar);
  anaLay->addWidget(new QLabel("Educational Video Share:"));
  anaLay->addWidget(m_passiveBar);
  anaLay->addWidget(new QLabel("Distraction Share:"));
  anaLay->addWidget(m_distractBar);
  anaLay->addWidget(new QLabel("Recent Companion Sessions:"));
  anaLay->addWidget(m_pastSessionsList, 1);
  m_subTabs->addTab(anaTab, "Focus Analytics");

  // 4) AI Coach & Rewards
  auto* rewTab = new QWidget;
  auto* rewLay = new QVBoxLayout(rewTab);
  m_levelTitleLbl = new QLabel("Level 1 • Curious Mind");
  m_levelTitleLbl->setProperty("heading", true);
  m_xpBar = new QProgressBar;
  rewLay->addWidget(m_levelTitleLbl);
  rewLay->addWidget(m_xpBar);

  auto* cols = new QHBoxLayout;
  auto* col1 = new QVBoxLayout;
  col1->addWidget(new QLabel("Weekly Challenges"));
  m_challengesList = new QListWidget;
  col1->addWidget(m_challengesList);

  auto* col2 = new QVBoxLayout;
  col2->addWidget(new QLabel("Unlocked Badges"));
  m_badgesList = new QListWidget;
  col2->addWidget(m_badgesList);

  auto* col3 = new QVBoxLayout;
  col3->addWidget(new QLabel("Rewards Shop (Double-click to Redeem)"));
  m_rewardsList = new QListWidget;
  col3->addWidget(m_rewardsList);

  cols->addLayout(col1);
  cols->addLayout(col2);
  cols->addLayout(col3);
  rewLay->addLayout(cols, 1);
  m_subTabs->addTab(rewTab, "AI Coach & Rewards");

  root->addWidget(m_subTabs, 1);

  connect(m_rewardsList, &QListWidget::itemDoubleClicked, this, [this](QListWidgetItem* it) {
    const QString rewardId = it->data(Qt::UserRole).toString();
    if (rewardId.isEmpty()) return;
    QString msg;
    const bool ok = GamificationEngine::redeemReward(m_store->state(), rewardId, msg);
    if (ok) {
      m_store->saveLocal();
      m_store->pushToServer();
      emit m_store->dataChanged();
    }
    emit statusNotification(msg, ok ? "success" : "warning");
  });

  // Connect monitor & ollama signals
  connect(m_monitor, &CompanionMonitor::runningChanged, this, [this](bool running, bool paused) {
    m_startBtn->setEnabled(!running);
    m_pauseBtn->setEnabled(running);
    m_pauseBtn->setText(paused ? "Resume" : "Pause");
    m_evalNowBtn->setEnabled(running);
    m_stopBtn->setEnabled(running);
  });
  connect(m_monitor, &CompanionMonitor::previewUpdated, this, [this](const QImage& img) {
    if (img.isNull()) return;
    const QPixmap px = QPixmap::fromImage(img).scaled(m_previewLbl->size() - QSize(8, 8),
                                                      Qt::KeepAspectRatio, Qt::SmoothTransformation);
    m_previewLbl->setPixmap(px);
  });
  connect(m_monitor, &CompanionMonitor::lockStatusChanged, this, [this](const QString& txt) {
    m_lockBadgeLbl->setText(txt);
  });
  connect(m_monitor, &CompanionMonitor::metricsUpdated, this, &CompanionHubView::onMetricsUpdated);
  connect(m_monitor, &CompanionMonitor::classificationUpdated, this, &CompanionHubView::onClassificationUpdated);
  connect(m_monitor, &CompanionMonitor::pdfJumpConfirmationNeeded, this, [this](int candidatePage) {
    m_jumpBannerLbl->setText(QString("Jump detected to Page %1 — verify before updating bookmark?").arg(candidatePage));
    m_jumpConfirmBtn->setText(QString("Confirm Page %1").arg(candidatePage));
    m_jumpBanner->setVisible(true);
  });
  connect(m_monitor, &CompanionMonitor::pdfProgressUpdated, this,
          [this](int page, int total, int verifiedDone, const QString& toastMsg) {
    m_jumpBanner->setVisible(false);
    m_pdfStatusLbl->setText(
      QString("Confirmed Page: %1 / %2  •  Verified Dwell: ✓ +%3 pages done")
        .arg(page)
        .arg(total)
        .arg(verifiedDone));
    if (!toastMsg.isEmpty()) emit statusNotification(toastMsg, "info");
  });
  connect(m_monitor, &CompanionMonitor::sessionFinished, this,
          [this](const CompanionSessionRecord& rec, const QStringList& topics) {
    emit statusNotification(
      QString("AI Study session ended (%1 total, %2 focused).")
        .arg(formatDurationHuman(rec.totalDurationSec), formatDurationHuman(rec.focusedSec)),
      "success");
    if (!topics.isEmpty()) {
      openRecallQuizForTopics(topics);
    }
    refresh();
  });

  connect(m_ollama, &OllamaClient::recallQuestionsReady, this,
          [this](const QString& title, const QList<RecallQuestion>& qs, const QString& err) {
    if (!err.isEmpty() || qs.isEmpty()) {
      m_quizStatusLbl->setText(QString("Quiz generation notice: %1").arg(err.isEmpty() ? "No questions returned" : err));
      return;
    }
    m_quizStatusLbl->setText(title);
    renderQuizForm(qs);
  });
  connect(m_ollama, &OllamaClient::recallEvaluated, this,
          [this](const RecallEvalSummary& sum, const QString& err) {
    m_submitQuizBtn->setEnabled(true);
    if (!err.isEmpty()) {
      m_evalFeedbackLbl->setText(QString("Evaluation failed: %1").arg(err));
      return;
    }
    QString text = QString("Overall Recall Score: %1% — %2\n").arg(sum.overallScore).arg(sum.summaryFeedback);
    for (const auto& ev : sum.evaluations) {
      text += QString("\n• %1%: %2").arg(ev.score).arg(ev.feedback);
    }
    m_evalFeedbackLbl->setText(text);
    const int xpGain = qMax(15, sum.overallScore);
    const QStringList msgs = m_store->awardXp(xpGain, "Completed active recall quiz");
    if (!msgs.isEmpty()) emit statusNotification(msgs.join(" | "), "success");
    refresh();
  });

  refreshScreens();
  refresh();
}

void CompanionHubView::refreshScreens() {
  m_screenCombo->clear();
  const auto names = ScreenCaptureService::availableScreenNames();
  for (int i = 0; i < names.size(); ++i) {
    m_screenCombo->addItem(names[i], i);
  }
}

void CompanionHubView::refresh() {
  const QString prevSelected = m_courseCombo->currentData().toString();
  m_courseCombo->clear();
  int selectIdx = 0;
  const QString preferred = prevSelected.isEmpty() ? m_store->state().activeCourseId : prevSelected;
  for (int i = 0; i < m_store->state().courses.size(); ++i) {
    const auto& c = m_store->state().courses[i];
    m_courseCombo->addItem(QString("%1 (%2)").arg(c.title, courseTypeToString(c.type).toUpper()), c.id);
    if (c.id == preferred) selectIdx = i;
  }
  if (!m_store->state().courses.isEmpty()) m_courseCombo->setCurrentIndex(selectIdx);

  rebuildKnowledgeAndGamification();
}

void CompanionHubView::rebuildKnowledgeAndGamification() {
  // Topics list
  m_topicsList->clear();
  const QString filter = m_topicFilterCombo->currentText();
  for (auto it = m_store->state().trackedTopics.cbegin(); it != m_store->state().trackedTopics.cend(); ++it) {
    const TrackedTopic& tp = it.value();
    if (filter == "STUDIED" && tp.state != "STUDIED") continue;
    if (filter == "MASTERED" && tp.state != "MASTERED") continue;
    auto* item = new QListWidgetItem(
      QString("[%1] %2 (%3) — %4")
        .arg(tp.state, tp.name, tp.subject, formatDurationHuman(tp.studySeconds)));
    item->setData(Qt::UserRole, tp.name);
    m_topicsList->addItem(item);
  }
  if (m_topicsList->count() == 0) {
    m_topicsList->addItem("No tracked topics yet — start an AI monitoring session while studying.");
  }

  // Analytics
  qint64 totFocus = 0, totVid = 0, totProb = 0, totRead = 0, totDis = 0, totDur = 0;
  m_pastSessionsList->clear();
  for (int i = m_store->state().companionSessions.size() - 1; i >= 0; --i) {
    const auto& rec = m_store->state().companionSessions[i];
    totFocus += rec.focusedSec;
    totVid += rec.educationalVideoSec;
    totProb += rec.problemSolvingSec;
    totRead += rec.readingSec;
    totDis += rec.distractionSec;
    totDur += qMax<qint64>(1, rec.totalDurationSec);

    if (m_pastSessionsList->count() < 15) {
      m_pastSessionsList->addItem(
        QString("Session • %1 total • %2 focused • %3% efficiency • Topics: %4")
          .arg(formatDurationHuman(rec.totalDurationSec), formatDurationHuman(rec.focusedSec))
          .arg(qRound(rec.efficiencyRatio * 100.0))
          .arg(rec.topics.isEmpty() ? "General" : rec.topics.join(", ")));
    }
  }
  const qint64 denom = qMax<qint64>(1, totDur);
  m_activeBar->setValue(qBound(0, static_cast<int>(((totProb + totRead) * 100) / denom), 100));
  m_passiveBar->setValue(qBound(0, static_cast<int>((totVid * 100) / denom), 100));
  m_distractBar->setValue(qBound(0, static_cast<int>((totDis * 100) / denom), 100));
  m_analyticsSummaryLbl->setText(
    QString("Lifetime AI-Verified Focus: %1 across %2 recorded session(s).")
      .arg(formatDurationHuman(totFocus))
      .arg(m_store->state().companionSessions.size()));

  // Gamification
  const auto& gm = m_store->state().gamification;
  const int nextXp = GamificationEngine::xpForLevel(gm.level);
  m_levelTitleLbl->setText(QString("Level %1 • %2 (%3 / %4 XP)")
                             .arg(gm.level)
                             .arg(GamificationEngine::levelTitle(gm.level))
                             .arg(gm.xp)
                             .arg(nextXp));
  m_xpBar->setValue(nextXp > 0 ? qBound(0, (gm.xp * 100) / nextXp, 100) : 0);

  m_challengesList->clear();
  for (const auto& ch : gm.challenges) {
    m_challengesList->addItem(QString("%1 %2 (+%3 XP)")
                                .arg(ch.completed ? "[DONE]" : "[TODO]", ch.title)
                                .arg(ch.xp));
  }
  m_badgesList->clear();
  for (const auto& b : gm.badges) {
    m_badgesList->addItem(QString("★ %1 — %2").arg(b.title, b.desc));
  }
  m_rewardsList->clear();
  for (const auto& rw : m_store->state().rewards) {
    auto* item = new QListWidgetItem(
      QString("%1 (%2 XP) [%3] — redeemed %4x")
        .arg(rw.name)
        .arg(rw.costXp)
        .arg(rw.category)
        .arg(rw.redeemedCount));
    item->setData(Qt::UserRole, rw.id);
    m_rewardsList->addItem(item);
  }
}

void CompanionHubView::onStartClicked() {
  const QString cid = m_courseCombo->currentData().toString();
  const int scrIdx = m_screenCombo->currentData().toInt();
  const int intervalSec = m_intervalCombo->currentData().toInt();
  const qint64 idleMs = m_idleCombo->currentData().toLongLong();

  m_timelineList->clear();
  m_jumpBanner->setVisible(false);
  m_pdfStatusLbl->setText("PDF Auto-Tracker: Watching captured screen...");
  m_monitor->startSession(cid, scrIdx, intervalSec, 0.05, idleMs);
}

void CompanionHubView::onStopClicked() {
  m_monitor->stopSession();
  m_jumpBanner->setVisible(false);
}

void CompanionHubView::onMetricsUpdated(const MonitorMetrics& m) {
  m_valTotalLbl->setText(formatSeconds(m.totalElapsedSec, true));
  m_valFocusLbl->setText(formatSeconds(m.focusedSec, true));
  m_valVideoLbl->setText(formatSeconds(m.videoSec, true));
  m_valProblemLbl->setText(formatSeconds(m.problemSolvingSec, true));
  m_valDistractLbl->setText(formatSeconds(m.distractionSec, true));

  const int eff = m.efficiencyPercent();
  m_valEffLbl->setText(eff < 0 ? "--%" : QString("%1%").arg(eff));

  if (m.confirmedPage > 0) {
    m_pdfStatusLbl->setText(QString("Confirmed Page: %1  •  Verified Dwell: ✓ +%2 pages done")
                              .arg(m.confirmedPage)
                              .arg(m.verifiedPagesDone));
  }
}

void CompanionHubView::onClassificationUpdated(const ActivityObservation& obs) {
  const QString line = QString("[%1] %2  •  %3 / %4  (%5%)")
                         .arg(obs.timestamp.mid(11, 8), obs.activityType,
                              obs.subject.isEmpty() ? "Study" : obs.subject,
                              obs.topic.isEmpty() ? obs.reason : obs.topic)
                         .arg(qRound(obs.confidence * 100.0));
  m_timelineList->insertItem(0, line);
  while (m_timelineList->count() > 120) {
    delete m_timelineList->takeItem(m_timelineList->count() - 1);
  }
}

void CompanionHubView::onGenerateQuizClicked() {
  QStringList topics;
  for (auto it = m_store->state().trackedTopics.cbegin(); it != m_store->state().trackedTopics.cend(); ++it) {
    topics << it.value().name;
  }
  if (topics.isEmpty()) {
    if (const Course* c = m_store->activeCourse()) topics << c->title;
    else topics << "Core Study Concepts";
  }
  openRecallQuizForTopics(topics);
}

void CompanionHubView::openRecallQuizForTopics(const QStringList& topics) {
  m_subTabs->setCurrentIndex(1);
  m_quizStatusLbl->setText("Asking local Ollama to generate 3 active-recall questions...");
  m_evalFeedbackLbl->clear();
  m_ollama->generateRecallQuestions(topics);
}

void CompanionHubView::renderQuizForm(const QList<RecallQuestion>& questions) {
  while (QLayoutItem* item = m_quizBoxLay->takeAt(0)) {
    if (QWidget* w = item->widget()) w->deleteLater();
    delete item;
  }
  m_answerEdits.clear();
  m_activeQuestions = questions;

  for (int i = 0; i < questions.size(); ++i) {
    auto* lbl = new QLabel(QString("Q%1 [%2]: %3").arg(i + 1).arg(questions[i].topic, questions[i].question));
    lbl->setWordWrap(true);
    lbl->setStyleSheet("font-weight: 700; color: #f8fafc;");
    auto* edit = new QPlainTextEdit;
    edit->setMaximumHeight(68);
    edit->setPlaceholderText("Write your explanation from memory...");
    m_quizBoxLay->addWidget(lbl);
    m_quizBoxLay->addWidget(edit);
    m_answerEdits << edit;
  }
  m_submitQuizBtn->setVisible(!questions.isEmpty());
}

void CompanionHubView::onSubmitQuizClicked() {
  if (m_activeQuestions.isEmpty()) return;
  QStringList answers;
  for (auto* e : m_answerEdits) answers << e->toPlainText().trimmed();
  m_submitQuizBtn->setEnabled(false);
  m_evalFeedbackLbl->setText("Grading your answers with Ollama...");
  m_ollama->evaluateRecallAnswers(m_activeQuestions, answers);
}

} // namespace deepstudy
