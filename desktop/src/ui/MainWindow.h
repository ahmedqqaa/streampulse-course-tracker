#pragma once

#include <QComboBox>
#include <QLabel>
#include <QMainWindow>
#include <QPushButton>
#include <QStackedWidget>
#include <QTimer>

namespace deepstudy {

class CompanionHubView;
class CompanionMonitor;
class DataStore;
class MemeFocusView;
class MemeOverlayDialog;
class OllamaClient;
class PdfWorkspaceView;
class RoadmapView;
class StudyTimer;

class MainWindow : public QMainWindow {
  Q_OBJECT

public:
  explicit MainWindow(QWidget* parent = nullptr);
  ~MainWindow() override;

private slots:
  void refreshAllUi();
  void onCourseComboChanged(int idx);
  void openNewCourseDialog();
  void openEditCourseDialog();
  void openImportOutlineDialog();
  void openQuickLogDialog();
  void openScreenshotOcrDialog();
  void openAuthDialog();
  void openSettingsDialog();
  void showToast(const QString& msg, const QString& level = "info");

private:
  void switchTab(int index);
  void updateHeaderStats();
  void triggerMemeAlert(const QString& source, const QString& reason, const QString& subject,
                        const QString& topic, bool forceImmediate, bool forceChaos);

  DataStore* m_store = nullptr;
  StudyTimer* m_timer = nullptr;
  OllamaClient* m_ollama = nullptr;
  CompanionMonitor* m_monitor = nullptr;
  MemeOverlayDialog* m_memeOverlay = nullptr;

  QComboBox* m_courseCombo = nullptr;
  QPushButton* m_navBtns[4]{};
  QLabel* m_streakPill = nullptr;
  QLabel* m_todayPill = nullptr;
  QPushButton* m_timerBtn = nullptr;
  QPushButton* m_accountBtn = nullptr;

  QStackedWidget* m_stack = nullptr;
  RoadmapView* m_roadmapView = nullptr;
  PdfWorkspaceView* m_pdfView = nullptr;
  CompanionHubView* m_companionView = nullptr;
  MemeFocusView* m_memeView = nullptr;

  QTimer m_focusLostTimer;
  bool m_syncingCourseCombo = false;
};

} // namespace deepstudy
