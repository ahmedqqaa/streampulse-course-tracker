#pragma once

#include <QBarCategoryAxis>
#include <QBarSeries>
#include <QBarSet>
#include <QChart>
#include <QChartView>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QPlainTextEdit>
#include <QProgressBar>
#include <QPushButton>
#include <QValueAxis>
#include <QWidget>

namespace deepstudy {

class DataStore;

class RoadmapView : public QWidget {
  Q_OBJECT

public:
  explicit RoadmapView(DataStore* store, QWidget* parent = nullptr);

  void refresh();

signals:
  void editCourseRequested();
  void importOutlineRequested();
  void openPdfReaderRequested();
  void statusNotification(const QString& msg, const QString& level);

private slots:
  void onAddTask();
  void onSaveNotes();
  void onUpdateProgressClicked();

private:
  void rebuildChart();
  void rebuildTasksList();
  void rebuildActivityList();

  DataStore* m_store = nullptr;
  int m_taskFilter = 0; // 0=All, 1=Incomplete, 2=Completed

  QLabel* m_dailySummaryLbl = nullptr;
  QProgressBar* m_dailyGoalBar = nullptr;
  QChartView* m_chartView = nullptr;
  QListWidget* m_activityList = nullptr;

  QLabel* m_courseTitleLbl = nullptr;
  QLabel* m_courseBadgeLbl = nullptr;
  QLabel* m_courseProgressTextLbl = nullptr;
  QProgressBar* m_courseBar = nullptr;
  QPushButton* m_openPdfBtn = nullptr;

  QLineEdit* m_newTaskTitle = nullptr;
  QLineEdit* m_newTaskMarker = nullptr;
  QPushButton* m_filterAllBtn = nullptr;
  QPushButton* m_filterTodoBtn = nullptr;
  QPushButton* m_filterDoneBtn = nullptr;
  QListWidget* m_tasksList = nullptr;

  QPlainTextEdit* m_notesEdit = nullptr;
};

} // namespace deepstudy
