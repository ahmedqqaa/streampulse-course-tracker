#include "ui/MainWindow.h"
#include "ai/CompanionMonitor.h"
#include "ai/OllamaClient.h"
#include "core/AppVersion.h"
#include "core/DataStore.h"
#include "core/FormatUtils.h"
#include "core/StudyTimer.h"
#include "media/MemeOverlayDialog.h"
#include "ui/AuthDialog.h"
#include "ui/CompanionHubView.h"
#include "ui/CourseDialog.h"
#include "ui/MemeFocusView.h"
#include "ui/OutlineImportDialog.h"
#include "ui/PdfWorkspaceView.h"
#include "ui/QuickLogDialog.h"
#include "ui/RoadmapView.h"
#include "ui/ScreenshotOcrDialog.h"
#include "ui/SettingsDialog.h"
#include <QApplication>
#include <QDateTime>
#include <QFrame>
#include <QHBoxLayout>
#include <QIcon>
#include <QStatusBar>
#include <QVBoxLayout>
#include <algorithm>

namespace deepstudy {

MainWindow::MainWindow(QWidget* parent) : QMainWindow(parent) {
  setWindowTitle(QString("DeepStudy Desktop %1").arg(kAppVersion));
  resize(1380, 880);

  m_store = new DataStore(this);
  m_store->loadLocal();

  m_timer = new StudyTimer(this);
  m_ollama = new OllamaClient(this);
  m_ollama->setBaseUrl(m_store->state().settings.ollamaUrl);
  m_ollama->setModel(m_store->state().settings.visionModel);

  m_monitor = new CompanionMonitor(m_store, m_ollama, this);
  m_memeOverlay = new MemeOverlayDialog(this);

  auto* central = new QWidget;
  central->setObjectName("MainSurface");
  auto* root = new QVBoxLayout(central);
  root->setContentsMargins(10, 10, 10, 6);
  root->setSpacing(8);

  // TOP HEADER BAR
  auto* topBar = new QFrame;
  topBar->setProperty("card", true);
  auto* barLay = new QHBoxLayout(topBar);
  barLay->setContentsMargins(12, 8, 12, 8);
  barLay->setSpacing(8);

  auto* logoLbl = new QLabel;
  logoLbl->setPixmap(QIcon(":/icons/deepstudy.svg").pixmap(28, 28));
  auto* brandLbl = new QLabel("DeepStudy");
  brandLbl->setStyleSheet("font-size:17px; font-weight:900; color:#ffffff;");
  barLay->addWidget(logoLbl);
  barLay->addWidget(brandLbl);
  barLay->addSpacing(8);

  const QStringList tabTitles = {"Roadmap", "PDF Reader", "AI Study Hub", "MemeFocus"};
  for (int i = 0; i < 4; ++i) {
    m_navBtns[i] = new QPushButton(tabTitles[i]);
    m_navBtns[i]->setCheckable(true);
    m_navBtns[i]->setProperty("navtab", true);
    connect(m_navBtns[i], &QPushButton::clicked, this, [this, i]() { switchTab(i); });
    barLay->addWidget(m_navBtns[i]);
  }
  barLay->addSpacing(8);

  m_courseCombo = new QComboBox;
  m_courseCombo->setMinimumWidth(190);
  m_courseCombo->setMaximumWidth(260);
  connect(m_courseCombo, &QComboBox::currentIndexChanged, this, &MainWindow::onCourseComboChanged);

  auto* newCourseBtn = new QPushButton("+ New");
  newCourseBtn->setProperty("primary", true);
  connect(newCourseBtn, &QPushButton::clicked, this, &MainWindow::openNewCourseDialog);

  barLay->addWidget(m_courseCombo);
  barLay->addWidget(newCourseBtn);
  barLay->addStretch();

  m_streakPill = new QLabel("0d streak");
  m_streakPill->setStyleSheet("background:#1e1b4b; color:#a5b4fc; border:1px solid #4338ca; border-radius:8px; padding:4px 10px; font-weight:700;");
  m_todayPill = new QLabel("Today: 0m");
  m_todayPill->setStyleSheet("background:#064e3b; color:#6ee7b7; border:1px solid #059669; border-radius:8px; padding:4px 10px; font-weight:700;");
  m_timerBtn = new QPushButton("▶ 00:25:00");
  m_timerBtn->setProperty("accent", "cyan");
  connect(m_timerBtn, &QPushButton::clicked, m_timer, &StudyTimer::toggle);

  auto* quickLogBtn = new QPushButton("Quick Log");
  connect(quickLogBtn, &QPushButton::clicked, this, &MainWindow::openQuickLogDialog);

  auto* scanBtn = new QPushButton("Scan OCR");
  scanBtn->setProperty("accent", "emerald");
  connect(scanBtn, &QPushButton::clicked, this, &MainWindow::openScreenshotOcrDialog);

  auto* settingsBtn = new QPushButton("Settings");
  connect(settingsBtn, &QPushButton::clicked, this, &MainWindow::openSettingsDialog);

  m_accountBtn = new QPushButton("Sync Account");
  connect(m_accountBtn, &QPushButton::clicked, this, &MainWindow::openAuthDialog);

  barLay->addWidget(m_streakPill);
  barLay->addWidget(m_todayPill);
  barLay->addWidget(m_timerBtn);
  barLay->addWidget(quickLogBtn);
  barLay->addWidget(scanBtn);
  barLay->addWidget(settingsBtn);
  barLay->addWidget(m_accountBtn);
  root->addWidget(topBar);

  // STACKED WORKSPACES
  m_stack = new QStackedWidget;
  m_roadmapView = new RoadmapView(m_store);
  m_pdfView = new PdfWorkspaceView(m_store, m_timer);
  m_companionView = new CompanionHubView(m_store, m_ollama, m_monitor);
  m_memeView = new MemeFocusView(m_store, m_ollama);

  m_stack->addWidget(m_roadmapView);
  m_stack->addWidget(m_pdfView);
  m_stack->addWidget(m_companionView);
  m_stack->addWidget(m_memeView);
  root->addWidget(m_stack, 1);

  setCentralWidget(central);
  statusBar()->setStyleSheet("color:#94a3b8; background:#070a13;");

  // WIRING
  connect(m_store, &DataStore::dataChanged, this, &MainWindow::refreshAllUi);
  connect(m_store, &DataStore::notificationRequested, this, &MainWindow::showToast);
  connect(m_store, &DataStore::authChanged, this, [this](bool, const QString& msg) {
    showToast(msg, "info");
    updateHeaderStats();
  });

  connect(m_roadmapView, &RoadmapView::editCourseRequested, this, &MainWindow::openEditCourseDialog);
  connect(m_roadmapView, &RoadmapView::importOutlineRequested, this, &MainWindow::openImportOutlineDialog);
  connect(m_roadmapView, &RoadmapView::openPdfReaderRequested, this, [this]() { switchTab(1); });
  connect(m_roadmapView, &RoadmapView::statusNotification, this, &MainWindow::showToast);
  connect(m_pdfView, &PdfWorkspaceView::statusNotification, this, &MainWindow::showToast);
  connect(m_companionView, &CompanionHubView::statusNotification, this, &MainWindow::showToast);
  connect(m_memeView, &MemeFocusView::statusNotification, this, &MainWindow::showToast);

  connect(m_timer, &StudyTimer::ticked, this, &MainWindow::updateHeaderStats);
  connect(m_timer, &StudyTimer::stateChanged, this, &MainWindow::updateHeaderStats);
  connect(m_timer, &StudyTimer::phaseChanged, this, [this](const QString& msg) { showToast(msg, "success"); });

  // Screen-driven MemeFocus triggers (NO webcam)
  connect(m_monitor, &CompanionMonitor::distractionDetected, this,
          [this](const QString& source, const QString& reason, const QString& subject, const QString& topic) {
    const auto& cfg = m_store->state().settings.memeFocus;
    if (!cfg.enabled) return;
    const bool isIdleSrc = source.contains("Idle", Qt::CaseInsensitive) || source == "inactive";
    if (isIdleSrc && !cfg.triggerOnInactive) return;
    if (!isIdleSrc && !cfg.triggerOnAiDistraction) return;
    triggerMemeAlert(source, reason, subject, topic, false, cfg.chaosMode);
  });

  connect(m_monitor, &CompanionMonitor::distractionCleared, this, [this]() {
    if (m_memeOverlay->isActive()) {
      m_memeOverlay->dismiss();
    }
  });

  connect(m_memeView, &MemeFocusView::testMemeRequested, this, [this](bool chaos) {
    const Course* c = m_store->activeCourse();
    triggerMemeAlert("manual", chaos ? "Chaos mode stress test" : "Manual captured-screen accountability test",
                     c ? c->title : "Study Focus", c ? c->title : "Active Goal", true, chaos);
  });

  connect(m_memeOverlay, &MemeOverlayDialog::memeGenerated, m_memeView, &MemeFocusView::addGeneratedMeme);

  // Async AI roast update while MemeOverlay is warning/punishing
  connect(m_ollama, &OllamaClient::roastCaptionReady, this, [this](const QString& top, const QString& bottom) {
    if (m_memeOverlay->isActive()) {
      m_memeOverlay->updateRoastCaption(top, bottom);
    }
  });

  // Optional window focus-loss trigger (no camera)
  m_focusLostTimer.setSingleShot(true);
  m_focusLostTimer.setInterval(1500);
  connect(&m_focusLostTimer, &QTimer::timeout, this, [this]() {
    const auto& cfg = m_store->state().settings.memeFocus;
    if (!cfg.enabled || !cfg.triggerOnFocusLost || m_memeOverlay->isActive()) return;
    if (QApplication::activeModalWidget() != nullptr) return;
    if (QApplication::applicationState() == Qt::ApplicationInactive) {
      const Course* c = m_store->activeCourse();
      triggerMemeAlert("focus_lost", "DeepStudy lost window focus during strict lock",
                       c ? c->title : "Your Study Goal", c ? c->title : "Study", false, cfg.chaosMode);
    }
  });

  connect(qApp, &QApplication::applicationStateChanged, this, [this](Qt::ApplicationState st) {
    const auto& cfg = m_store->state().settings.memeFocus;
    if (!cfg.enabled || !cfg.triggerOnFocusLost) return;
    if (st == Qt::ApplicationInactive) {
      m_focusLostTimer.start();
    } else if (st == Qt::ApplicationActive) {
      m_focusLostTimer.stop();
    }
  });

  switchTab(0);
  refreshAllUi();
  if (!m_store->state().authToken.isEmpty()) {
    m_store->syncFromServer();
  }
}

MainWindow::~MainWindow() {
  if (m_monitor && m_monitor->isRunning()) {
    m_monitor->stopSession();
  }
  m_store->saveLocal();
}

void MainWindow::switchTab(int index) {
  m_stack->setCurrentIndex(index);
  for (int i = 0; i < 4; ++i) {
    m_navBtns[i]->setChecked(i == index);
  }
}

void MainWindow::refreshAllUi() {
  m_syncingCourseCombo = true;
  m_courseCombo->clear();
  int activeIdx = 0;
  const auto& courses = m_store->state().courses;
  for (int i = 0; i < courses.size(); ++i) {
    const auto& c = courses[i];
    m_courseCombo->addItem(QString("[%1] %2").arg(courseTypeToString(c.type).toUpper(), c.title), c.id);
    if (c.id == m_store->state().activeCourseId) activeIdx = i;
  }
  if (!courses.isEmpty()) m_courseCombo->setCurrentIndex(activeIdx);
  m_syncingCourseCombo = false;

  updateHeaderStats();
  m_roadmapView->refresh();
  m_pdfView->refresh();
  m_companionView->refresh();
  m_memeView->refresh();
}

void MainWindow::updateHeaderStats() {
  m_streakPill->setText(QString("%1d streak").arg(m_store->calculateStreakDays()));
  m_todayPill->setText(QString("Today: %1").arg(formatDurationHuman(m_store->todayStudySeconds())));

  const QString icon = m_timer->isRunning() ? "⏸" : "▶";
  m_timerBtn->setText(QString("%1 %2").arg(icon, formatSeconds(m_timer->displaySeconds(), true)));

  const auto& st = m_store->state();
  m_accountBtn->setText(st.authToken.isEmpty() ? "Sign In / Sync" : QString("@%1").arg(st.username));
}

void MainWindow::onCourseComboChanged(int idx) {
  if (m_syncingCourseCombo || idx < 0) return;
  const QString cid = m_courseCombo->itemData(idx).toString();
  if (cid.isEmpty() || cid == m_store->state().activeCourseId) return;
  m_store->state().activeCourseId = cid;
  m_store->saveLocal();
  refreshAllUi();
}

void MainWindow::openNewCourseDialog() {
  CourseDialog dlg(nullptr, this);
  if (dlg.exec() == QDialog::Accepted) {
    const Course created = dlg.buildCourse();
    m_store->state().courses.append(created);
    m_store->state().activeCourseId = created.id;
    m_store->saveLocal();
    m_store->pushToServer();
    emit m_store->dataChanged();
    showToast(QString("Created course \"%1\"").arg(created.title), "success");
  }
}

void MainWindow::openEditCourseDialog() {
  Course* c = m_store->activeCourse();
  if (!c) return;
  CourseDialog dlg(c, this);
  if (dlg.exec() == QDialog::Accepted) {
    if (dlg.deleteRequested()) {
      const QString removedId = c->id;
      auto& list = m_store->state().courses;
      list.erase(std::remove_if(list.begin(), list.end(),
                                [&removedId](const Course& item) { return item.id == removedId; }),
                 list.end());
      m_store->state().activeCourseId = list.isEmpty() ? QString{} : list.first().id;
      showToast("Deleted course.", "warning");
    } else {
      *c = dlg.buildCourse();
      showToast(QString("Saved updates to \"%1\"").arg(c->title), "success");
    }
    m_store->saveLocal();
    m_store->pushToServer();
    emit m_store->dataChanged();
  }
}

void MainWindow::openImportOutlineDialog() {
  Course* c = m_store->activeCourse();
  if (!c) return;
  OutlineImportDialog dlg(*c, m_store->state().settings.serverUrl, this);
  if (dlg.exec() == QDialog::Accepted) {
    const auto tasks = dlg.importedTasks();
    if (!tasks.isEmpty()) {
      c->tasks.append(tasks);
      if (dlg.applyMetadata()) {
        if (!dlg.fetchedTitle().isEmpty()) c->title = dlg.fetchedTitle();
        if (dlg.fetchedDurationSec() > 0) c->totalDurationSeconds = dlg.fetchedDurationSec();
      }
      c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
      m_store->saveLocal();
      m_store->pushToServer();
      emit m_store->dataChanged();
      showToast(QString("Imported %1 milestones into \"%2\".").arg(tasks.size()).arg(c->title), "success");
    }
  }
}

void MainWindow::openQuickLogDialog() {
  if (m_store->state().courses.isEmpty()) return;
  QuickLogDialog dlg(m_store->state().courses, m_store->state().activeCourseId, this);
  if (dlg.exec() == QDialog::Accepted) {
    const QString cid = dlg.selectedCourseId();
    Course* c = m_store->findCourse(cid);
    const int newPg = (c && c->type == CourseType::Pdf && dlg.pagesRead() > 0)
                        ? (c->currentPage + dlg.pagesRead())
                        : -1;
    m_store->logStudySession(cid, dlg.minutes() * 60, "manual", dlg.studyMode(),
                             dlg.pagesRead(), newPg, dlg.notes());
    showToast(QString("Logged %1 minute(s).").arg(dlg.minutes()), "success");
  }
}

void MainWindow::openScreenshotOcrDialog() {
  if (m_store->state().courses.isEmpty()) return;
  ScreenshotOcrDialog dlg(m_store->state().courses, m_store->state().activeCourseId, m_ollama, this);
  if (dlg.exec() == QDialog::Accepted) {
    Course* c = m_store->findCourse(dlg.selectedCourseId());
    if (!c) return;
    if (dlg.isPdfResult()) {
      const int pgDelta = qMax(0, dlg.detectedPage() - c->currentPage);
      m_store->logStudySession(c->id, dlg.studyMinutes() * 60, "ocr", "reading",
                               pgDelta, dlg.detectedPage(), dlg.note());
      showToast(QString("OCR Bookmark set to Page %1.").arg(dlg.detectedPage()), "success");
    } else {
      c->currentProgressSeconds = qMax(c->currentProgressSeconds, dlg.detectedSeconds());
      c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
      m_store->logStudySession(c->id, dlg.studyMinutes() * 60, "ocr", "video",
                               0, -1, dlg.note().isEmpty() ? QString("OCR timestamp %1").arg(formatSeconds(dlg.detectedSeconds(), true)) : dlg.note());
      showToast(QString("OCR Video progress set to %1.").arg(formatSeconds(dlg.detectedSeconds(), true)), "success");
    }
  }
}

void MainWindow::openAuthDialog() {
  AuthDialog dlg(m_store, this);
  dlg.exec();
}

void MainWindow::openSettingsDialog() {
  SettingsDialog dlg(m_store, m_ollama, this);
  dlg.exec();
}

void MainWindow::showToast(const QString& msg, const QString& level) {
  statusBar()->showMessage(QString("[%1] %2").arg(level.toUpper(), msg), 6000);
}

void MainWindow::triggerMemeAlert(const QString& source, const QString& reason,
                                  const QString& subject, const QString& topic,
                                  bool forceImmediate, bool forceChaos) {
  const auto& cfg = m_store->state().settings.memeFocus;
  const auto clips = m_memeView->activeEnabledClips();
  m_memeOverlay->trigger(cfg, clips, m_store->activeCourse(), source, reason, subject, topic,
                         forceImmediate, forceChaos);
  if (m_ollama && m_ollama->isAvailable()) {
    m_ollama->generateRoastCaption(subject, reason);
  }
}

} // namespace deepstudy
