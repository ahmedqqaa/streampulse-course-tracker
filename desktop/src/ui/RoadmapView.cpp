#include "ui/RoadmapView.h"
#include "core/DataStore.h"
#include "core/FormatUtils.h"
#include "ui/PageProgressDialog.h"
#include <QCheckBox>
#include <QDateTime>
#include <QFrame>
#include <algorithm>
#include <QHBoxLayout>
#include <QInputDialog>
#include <QSplitter>
#include <QUuid>
#include <QVBoxLayout>

namespace deepstudy {

RoadmapView::RoadmapView(DataStore* store, QWidget* parent)
  : QWidget(parent), m_store(store) {
  auto* root = new QVBoxLayout(this);
  root->setContentsMargins(12, 12, 12, 12);
  root->setSpacing(12);

  auto* splitter = new QSplitter(Qt::Horizontal);

  // LEFT COLUMN: Daily goal + 7-day chart + Recent activity
  auto* leftPane = new QWidget;
  auto* leftLay = new QVBoxLayout(leftPane);
  leftLay->setContentsMargins(0, 0, 8, 0);
  leftLay->setSpacing(12);

  auto* goalCard = new QFrame;
  goalCard->setProperty("card", true);
  auto* goalLay = new QVBoxLayout(goalCard);
  goalLay->setContentsMargins(14, 14, 14, 14);
  auto* goalHdr = new QLabel("Daily Study Goal");
  goalHdr->setProperty("heading", true);
  m_dailySummaryLbl = new QLabel("0m / 2h 30m today");
  m_dailySummaryLbl->setProperty("muted", true);
  m_dailyGoalBar = new QProgressBar;
  m_dailyGoalBar->setRange(0, 100);
  m_dailyGoalBar->setMinimumHeight(20);
  goalLay->addWidget(goalHdr);
  goalLay->addWidget(m_dailySummaryLbl);
  goalLay->addWidget(m_dailyGoalBar);
  leftLay->addWidget(goalCard);

  auto* chartCard = new QFrame;
  chartCard->setProperty("card", true);
  auto* chartLay = new QVBoxLayout(chartCard);
  chartLay->setContentsMargins(12, 12, 12, 12);
  auto* chartHdr = new QLabel("Last 7 Days Focus Activity (Hours)");
  chartHdr->setProperty("heading", true);
  m_chartView = new QChartView;
  m_chartView->setRenderHint(QPainter::Antialiasing);
  m_chartView->setMinimumHeight(220);
  chartLay->addWidget(chartHdr);
  chartLay->addWidget(m_chartView);
  leftLay->addWidget(chartCard);

  auto* actCard = new QFrame;
  actCard->setProperty("card", true);
  auto* actLay = new QVBoxLayout(actCard);
  actLay->setContentsMargins(12, 12, 12, 12);
  auto* actHdr = new QLabel("Recent Logged Sessions");
  actHdr->setProperty("heading", true);
  m_activityList = new QListWidget;
  m_activityList->setStyleSheet("background: transparent; border: none; color: #cbd5e1;");
  actLay->addWidget(actHdr);
  actLay->addWidget(m_activityList, 1);
  leftLay->addWidget(actCard, 1);

  // RIGHT COLUMN: Active Course Hero + Milestones / Tasks + Notes
  auto* rightPane = new QWidget;
  auto* rightLay = new QVBoxLayout(rightPane);
  rightLay->setContentsMargins(8, 0, 0, 0);
  rightLay->setSpacing(12);

  auto* heroCard = new QFrame;
  heroCard->setProperty("card", true);
  auto* heroLay = new QVBoxLayout(heroCard);
  heroLay->setContentsMargins(16, 14, 16, 14);
  heroLay->setSpacing(8);

  auto* topHeroRow = new QHBoxLayout;
  m_courseBadgeLbl = new QLabel("VIDEO");
  m_courseBadgeLbl->setStyleSheet("background:#312e81; color:#c7d2fe; font-weight:800; padding:3px 10px; border-radius:6px;");
  m_courseTitleLbl = new QLabel("Select or create a course");
  m_courseTitleLbl->setStyleSheet("font-size:18px; font-weight:800; color:#ffffff;");
  topHeroRow->addWidget(m_courseBadgeLbl);
  topHeroRow->addWidget(m_courseTitleLbl, 1);

  m_openPdfBtn = new QPushButton("Open in PDF Reader");
  m_openPdfBtn->setProperty("accent", "cyan");
  m_openPdfBtn->setVisible(false);
  connect(m_openPdfBtn, &QPushButton::clicked, this, &RoadmapView::openPdfReaderRequested);

  auto* updateProgBtn = new QPushButton("Update Progress");
  updateProgBtn->setProperty("accent", "emerald");
  connect(updateProgBtn, &QPushButton::clicked, this, &RoadmapView::onUpdateProgressClicked);

  auto* importBtn = new QPushButton("Import Outline");
  connect(importBtn, &QPushButton::clicked, this, &RoadmapView::importOutlineRequested);

  auto* editBtn = new QPushButton("Edit");
  connect(editBtn, &QPushButton::clicked, this, &RoadmapView::editCourseRequested);

  topHeroRow->addWidget(m_openPdfBtn);
  topHeroRow->addWidget(updateProgBtn);
  topHeroRow->addWidget(importBtn);
  topHeroRow->addWidget(editBtn);
  heroLay->addLayout(topHeroRow);

  m_courseProgressTextLbl = new QLabel("0 / 0 (0%)");
  m_courseProgressTextLbl->setProperty("muted", true);
  m_courseBar = new QProgressBar;
  m_courseBar->setRange(0, 100);
  m_courseBar->setMinimumHeight(22);
  heroLay->addWidget(m_courseProgressTextLbl);
  heroLay->addWidget(m_courseBar);
  rightLay->addWidget(heroCard);

  auto* tasksCard = new QFrame;
  tasksCard->setProperty("card", true);
  auto* tasksLay = new QVBoxLayout(tasksCard);
  tasksLay->setContentsMargins(14, 14, 14, 14);
  tasksLay->setSpacing(8);

  auto* taskHdrRow = new QHBoxLayout;
  auto* tasksHdr = new QLabel("Chapters & Reading Checkpoints");
  tasksHdr->setProperty("heading", true);
  taskHdrRow->addWidget(tasksHdr);
  taskHdrRow->addStretch();

  m_filterAllBtn = new QPushButton("All");
  m_filterTodoBtn = new QPushButton("Remaining");
  m_filterDoneBtn = new QPushButton("Done");
  for (auto* b : {m_filterAllBtn, m_filterTodoBtn, m_filterDoneBtn}) {
    b->setCheckable(true);
    b->setProperty("navtab", true);
  }
  m_filterAllBtn->setChecked(true);
  auto setFilter = [this](int idx) {
    m_taskFilter = idx;
    m_filterAllBtn->setChecked(idx == 0);
    m_filterTodoBtn->setChecked(idx == 1);
    m_filterDoneBtn->setChecked(idx == 2);
    rebuildTasksList();
  };
  connect(m_filterAllBtn, &QPushButton::clicked, this, [setFilter]() { setFilter(0); });
  connect(m_filterTodoBtn, &QPushButton::clicked, this, [setFilter]() { setFilter(1); });
  connect(m_filterDoneBtn, &QPushButton::clicked, this, [setFilter]() { setFilter(2); });

  taskHdrRow->addWidget(m_filterAllBtn);
  taskHdrRow->addWidget(m_filterTodoBtn);
  taskHdrRow->addWidget(m_filterDoneBtn);
  tasksLay->addLayout(taskHdrRow);

  auto* addTaskRow = new QHBoxLayout;
  m_newTaskTitle = new QLineEdit;
  m_newTaskTitle->setPlaceholderText("New chapter / module / section title...");
  m_newTaskMarker = new QLineEdit;
  m_newTaskMarker->setPlaceholderText("Timestamp (e.g. 01:15:00) or Page (e.g. 42)");
  m_newTaskMarker->setMaximumWidth(240);
  auto* addBtn = new QPushButton("+ Add");
  addBtn->setProperty("primary", true);
  connect(addBtn, &QPushButton::clicked, this, &RoadmapView::onAddTask);
  addTaskRow->addWidget(m_newTaskTitle, 1);
  addTaskRow->addWidget(m_newTaskMarker);
  addTaskRow->addWidget(addBtn);
  tasksLay->addLayout(addTaskRow);

  m_tasksList = new QListWidget;
  m_tasksList->setStyleSheet("QListWidget { background: #090e1c; border: 1px solid #1c2742; border-radius: 10px; } "
                             "QListWidget::item { border-bottom: 1px solid #162038; padding: 4px; }");
  tasksLay->addWidget(m_tasksList, 1);
  rightLay->addWidget(tasksCard, 2);

  auto* notesCard = new QFrame;
  notesCard->setProperty("card", true);
  auto* notesLay = new QVBoxLayout(notesCard);
  notesLay->setContentsMargins(14, 12, 14, 12);
  auto* notesTop = new QHBoxLayout;
  auto* notesHdr = new QLabel("Course Study Notes");
  notesHdr->setProperty("heading", true);
  auto* saveNotesBtn = new QPushButton("Save Notes");
  connect(saveNotesBtn, &QPushButton::clicked, this, &RoadmapView::onSaveNotes);
  notesTop->addWidget(notesHdr);
  notesTop->addStretch();
  notesTop->addWidget(saveNotesBtn);
  notesLay->addLayout(notesTop);

  m_notesEdit = new QPlainTextEdit;
  m_notesEdit->setPlaceholderText("Capture formulas, key definitions, or summary takeaways for this course...");
  m_notesEdit->setMaximumHeight(110);
  notesLay->addWidget(m_notesEdit);
  rightLay->addWidget(notesCard);

  splitter->addWidget(leftPane);
  splitter->addWidget(rightPane);
  splitter->setStretchFactor(0, 4);
  splitter->setStretchFactor(1, 6);
  root->addWidget(splitter, 1);

  refresh();
}

void RoadmapView::refresh() {
  const qint64 todaySec = m_store->todayStudySeconds();
  const double goalSec = qMax(900.0, m_store->state().settings.dailyGoalHours * 3600.0);
  const int goalPct = qBound(0, qRound((todaySec * 100.0) / goalSec), 100);
  m_dailySummaryLbl->setText(QString("%1 studied today  |  Goal: %2 hrs  |  Streak: %3 day(s)")
                               .arg(formatDurationHuman(todaySec))
                               .arg(m_store->state().settings.dailyGoalHours, 0, 'f', 1)
                               .arg(m_store->calculateStreakDays()));
  m_dailyGoalBar->setValue(goalPct);

  rebuildChart();
  rebuildActivityList();

  const Course* active = m_store->activeCourse();
  if (!active) {
    m_courseTitleLbl->setText("No Course Selected");
    m_courseBadgeLbl->setText("NONE");
    m_courseProgressTextLbl->setText("Click + New Course in the top bar to start studying.");
    m_courseBar->setValue(0);
    m_openPdfBtn->setVisible(false);
    m_tasksList->clear();
    m_notesEdit->clear();
    return;
  }

  const CourseMeta meta = computeCourseMeta(*active);
  m_courseBadgeLbl->setText(meta.badgeText);
  m_courseTitleLbl->setText(active->title);
  m_courseProgressTextLbl->setText(
    QString("%1 / %2 (%3%)  •  Remaining: %4  •  Checkpoints: %5/%6")
      .arg(meta.currentFormatted, meta.totalFormatted)
      .arg(meta.percent)
      .arg(meta.remainingFormatted)
      .arg(meta.tasksCompleted)
      .arg(meta.tasksTotal));
  m_courseBar->setValue(meta.percent);
  m_openPdfBtn->setVisible(active->type == CourseType::Pdf);

  if (m_notesEdit->toPlainText() != active->notes) {
    m_notesEdit->setPlainText(active->notes);
  }

  rebuildTasksList();
}

void RoadmapView::rebuildChart() {
  const auto pts = m_store->past7DaysData();
  auto* set = new QBarSet("Study Hours");
  set->setColor(QColor("#6366f1"));
  set->setBorderColor(QColor("#818cf8"));

  QStringList cats;
  double maxHours = m_store->state().settings.dailyGoalHours;
  for (const auto& pt : pts) {
    *set << pt.hours;
    cats << pt.label;
    maxHours = qMax(maxHours, pt.hours);
  }

  auto* series = new QBarSeries;
  series->append(set);

  auto* chart = new QChart;
  chart->addSeries(series);
  chart->setBackgroundVisible(false);
  chart->setPlotAreaBackgroundVisible(false);
  chart->legend()->setVisible(false);
  chart->setMargins(QMargins(4, 4, 4, 4));

  auto* axisX = new QBarCategoryAxis;
  axisX->append(cats);
  axisX->setLabelsColor(QColor("#94a3b8"));
  chart->addAxis(axisX, Qt::AlignBottom);
  series->attachAxis(axisX);

  auto* axisY = new QValueAxis;
  axisY->setRange(0.0, qMax(1.0, maxHours * 1.15));
  axisY->setLabelsColor(QColor("#94a3b8"));
  axisY->setGridLineColor(QColor("#1e293b"));
  chart->addAxis(axisY, Qt::AlignLeft);
  series->attachAxis(axisY);

  QChart* old = m_chartView->chart();
  m_chartView->setChart(chart);
  if (old) old->deleteLater();
}

void RoadmapView::rebuildActivityList() {
  m_activityList->clear();
  const auto& logs = m_store->state().dailyLogs;
  QStringList dates = logs.keys();
  std::sort(dates.begin(), dates.end(), std::greater<QString>());

  int count = 0;
  for (const QString& d : dates) {
    const DailyLog& dl = logs[d];
    for (int i = dl.sessions.size() - 1; i >= 0 && count < 14; --i) {
      const auto& s = dl.sessions[i];
      QString line = QString("[%1] %2  •  %3")
                       .arg(d, s.courseTitle, formatDurationHuman(s.deltaSeconds));
      if (s.pagesRead > 0) line += QString("  (+%1 pages)").arg(s.pagesRead);
      if (!s.notes.isEmpty()) line += QString("  — %1").arg(s.notes.left(60));
      m_activityList->addItem(line);
      ++count;
    }
    if (count >= 14) break;
  }
  if (count == 0) {
    m_activityList->addItem("No study sessions logged yet.");
  }
}

void RoadmapView::rebuildTasksList() {
  m_tasksList->clear();
  Course* active = m_store->activeCourse();
  if (!active) return;

  for (int i = 0; i < active->tasks.size(); ++i) {
    const StudyTask& task = active->tasks[i];
    if (m_taskFilter == 1 && task.completed) continue;
    if (m_taskFilter == 2 && !task.completed) continue;

    auto* item = new QListWidgetItem(m_tasksList);
    auto* row = new QWidget;
    auto* lay = new QHBoxLayout(row);
    lay->setContentsMargins(8, 6, 8, 6);

    auto* chk = new QCheckBox(task.title);
    chk->setChecked(task.completed);
    chk->setStyleSheet(task.completed ? "color:#64748b; text-decoration: line-through;" : "color:#f1f5f9; font-weight:600;");

    QString marker;
    if (active->type == CourseType::Pdf && task.pageNumber > 0) {
      marker = QString("Page %1").arg(task.pageNumber);
    } else if (!task.timeStr.isEmpty()) {
      marker = task.timeStr;
    }
    auto* markerLbl = new QLabel(marker);
    markerLbl->setStyleSheet("color:#38bdf8; font-weight:700; min-width:74px;");

    auto* jumpBtn = new QPushButton("Set Progress");
    jumpBtn->setMaximumHeight(28);
    auto* delBtn = new QPushButton("Remove");
    delBtn->setMaximumHeight(28);
    delBtn->setProperty("accent", "rose");

    const QString taskId = task.id;
    connect(chk, &QCheckBox::toggled, this, [this, taskId](bool checked) {
      Course* c = m_store->activeCourse();
      if (!c) return;
      for (auto& t : c->tasks) {
        if (t.id == taskId) {
          t.completed = checked;
          t.completedAt = checked ? QDateTime::currentDateTimeUtc().toString(Qt::ISODate) : "";
          break;
        }
      }
      c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
      m_store->saveLocal();
      m_store->pushToServer();
      emit m_store->dataChanged();
    });

    connect(jumpBtn, &QPushButton::clicked, this, [this, taskId]() {
      Course* c = m_store->activeCourse();
      if (!c) return;
      for (auto& t : c->tasks) {
        if (t.id == taskId) {
          t.completed = true;
          if (c->type == CourseType::Pdf && t.pageNumber > 0) {
            c->currentPage = qMax(c->currentPage, t.pageNumber);
          } else if (t.timestampSeconds > 0) {
            c->currentProgressSeconds = qMax(c->currentProgressSeconds, t.timestampSeconds);
          }
          break;
        }
      }
      c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
      m_store->saveLocal();
      m_store->pushToServer();
      emit statusNotification("Course position updated from milestone.", "success");
      emit m_store->dataChanged();
    });

    connect(delBtn, &QPushButton::clicked, this, [this, taskId]() {
      Course* c = m_store->activeCourse();
      if (!c) return;
      c->tasks.erase(std::remove_if(c->tasks.begin(), c->tasks.end(),
                                    [&taskId](const StudyTask& st) { return st.id == taskId; }),
                     c->tasks.end());
      c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
      m_store->saveLocal();
      m_store->pushToServer();
      emit m_store->dataChanged();
    });

    lay->addWidget(chk, 1);
    lay->addWidget(markerLbl);
    lay->addWidget(jumpBtn);
    lay->addWidget(delBtn);

    item->setSizeHint(QSize(0, 44));
    m_tasksList->addItem(item);
    m_tasksList->setItemWidget(item, row);
  }
}

void RoadmapView::onAddTask() {
  Course* c = m_store->activeCourse();
  if (!c) return;
  const QString title = m_newTaskTitle->text().trimmed();
  if (title.isEmpty()) return;

  StudyTask task;
  task.id = QUuid::createUuid().toString(QUuid::WithoutBraces).left(12);
  task.title = title;

  const QString marker = m_newTaskMarker->text().trimmed();
  if (c->type == CourseType::Pdf) {
    bool ok = false;
    const int pg = marker.toInt(&ok);
    task.pageNumber = ok ? qMax(1, pg) : qMax(1, c->currentPage + 10);
  } else {
    task.timestampSeconds = parseTimestamp(marker);
    task.timeStr = marker.isEmpty() ? formatSeconds(c->currentProgressSeconds, true) : marker;
  }

  c->tasks.append(task);
  c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
  m_newTaskTitle->clear();
  m_newTaskMarker->clear();
  m_store->saveLocal();
  m_store->pushToServer();
  emit m_store->dataChanged();
}

void RoadmapView::onSaveNotes() {
  Course* c = m_store->activeCourse();
  if (!c) return;
  c->notes = m_notesEdit->toPlainText();
  c->lastUpdated = QDateTime::currentDateTimeUtc().toString(Qt::ISODate);
  m_store->saveLocal();
  m_store->pushToServer();
  emit statusNotification("Notes saved.", "success");
}

void RoadmapView::onUpdateProgressClicked() {
  Course* c = m_store->activeCourse();
  if (!c) return;

  if (c->type == CourseType::Pdf) {
    PageProgressDialog dlg(*c, 25, this);
    if (dlg.exec() == QDialog::Accepted) {
      const int pagesDelta = qMax(0, dlg.newPage() - c->currentPage);
      m_store->logStudySession(c->id, dlg.minutes() * 60, "manual", "reading",
                               pagesDelta, dlg.newPage(), dlg.note());
      emit statusNotification(QString("Updated PDF to page %1.").arg(dlg.newPage()), "success");
    }
    return;
  }

  bool ok = false;
  const QString curr = formatSeconds(c->currentProgressSeconds, true);
  const QString ts = QInputDialog::getText(this, "Update Video Timestamp",
                                           "Enter current timestamp (MM:SS or HH:MM:SS):",
                                           QLineEdit::Normal, curr, &ok);
  if (!ok || ts.trimmed().isEmpty()) return;
  const qint64 sec = parseTimestamp(ts.trimmed());
  const qint64 delta = qMax<qint64>(0, sec - c->currentProgressSeconds);
  c->currentProgressSeconds = sec;
  c->manualEditAt = QDateTime::currentMSecsSinceEpoch();
  if (delta > 0) {
    m_store->logStudySession(c->id, delta, "manual", "video", 0, -1,
                             QString("Updated position to %1").arg(formatSeconds(sec, true)));
  } else {
    m_store->saveLocal();
    emit m_store->dataChanged();
  }
}

} // namespace deepstudy
