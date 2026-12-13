#pragma once

#include "ai/CompanionMonitor.h"
#include "ai/OllamaClient.h"
#include <QComboBox>
#include <QFrame>
#include <QLabel>
#include <QListWidget>
#include <QPlainTextEdit>
#include <QProgressBar>
#include <QPushButton>
#include <QTabWidget>
#include <QVBoxLayout>
#include <QWidget>

namespace deepstudy {

class DataStore;

class CompanionHubView : public QWidget {
  Q_OBJECT

public:
  CompanionHubView(DataStore* store, OllamaClient* ollama, CompanionMonitor* monitor, QWidget* parent = nullptr);

  void refresh();
  void openRecallQuizForTopics(const QStringList& topics);

signals:
  void statusNotification(const QString& msg, const QString& level);

private slots:
  void refreshScreens();
  void onStartClicked();
  void onStopClicked();
  void onMetricsUpdated(const MonitorMetrics& m);
  void onClassificationUpdated(const ActivityObservation& obs);
  void onGenerateQuizClicked();
  void onSubmitQuizClicked();

private:
  void rebuildKnowledgeAndGamification();
  void renderQuizForm(const QList<RecallQuestion>& questions);

  DataStore* m_store = nullptr;
  OllamaClient* m_ollama = nullptr;
  CompanionMonitor* m_monitor = nullptr;

  QComboBox* m_screenCombo = nullptr;
  QComboBox* m_courseCombo = nullptr;
  QComboBox* m_intervalCombo = nullptr;
  QComboBox* m_idleCombo = nullptr;
  QPushButton* m_startBtn = nullptr;
  QPushButton* m_pauseBtn = nullptr;
  QPushButton* m_evalNowBtn = nullptr;
  QPushButton* m_stopBtn = nullptr;

  QLabel* m_previewLbl = nullptr;
  QLabel* m_lockBadgeLbl = nullptr;
  QLabel* m_pdfStatusLbl = nullptr;
  QFrame* m_jumpBanner = nullptr;
  QLabel* m_jumpBannerLbl = nullptr;
  QPushButton* m_jumpConfirmBtn = nullptr;

  QLabel* m_valTotalLbl = nullptr;
  QLabel* m_valFocusLbl = nullptr;
  QLabel* m_valVideoLbl = nullptr;
  QLabel* m_valProblemLbl = nullptr;
  QLabel* m_valDistractLbl = nullptr;
  QLabel* m_valEffLbl = nullptr;

  QTabWidget* m_subTabs = nullptr;
  QListWidget* m_timelineList = nullptr;

  QComboBox* m_topicFilterCombo = nullptr;
  QListWidget* m_topicsList = nullptr;
  QLabel* m_quizStatusLbl = nullptr;
  QVBoxLayout* m_quizBoxLay = nullptr;
  QPushButton* m_submitQuizBtn = nullptr;
  QList<RecallQuestion> m_activeQuestions;
  QList<QPlainTextEdit*> m_answerEdits;
  QLabel* m_evalFeedbackLbl = nullptr;

  QLabel* m_analyticsSummaryLbl = nullptr;
  QProgressBar* m_activeBar = nullptr;
  QProgressBar* m_passiveBar = nullptr;
  QProgressBar* m_distractBar = nullptr;
  QListWidget* m_pastSessionsList = nullptr;

  QLabel* m_levelTitleLbl = nullptr;
  QProgressBar* m_xpBar = nullptr;
  QListWidget* m_challengesList = nullptr;
  QListWidget* m_badgesList = nullptr;
  QListWidget* m_rewardsList = nullptr;
};

} // namespace deepstudy
