#include "ui/CourseDialog.h"

#include "core/FormatUtils.h"
#include <QDateTime>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QPushButton>
#include <QVBoxLayout>
#include <cmath>

namespace deepstudy {

CourseDialog::CourseDialog(const Course* existing, QWidget* parent) : QDialog(parent) {
  m_isEditing = (existing != nullptr);
  if (existing) m_baseCourse = *existing;

  setWindowTitle(m_isEditing ? "Edit Study Material" : "Add Study Material");
  setMinimumWidth(460);

  auto* root = new QVBoxLayout(this);
  auto* form = new QFormLayout();

  m_titleEdit = new QLineEdit(existing ? existing->title : "");
  m_titleEdit->setPlaceholderText("e.g. Underground Mining / Python Full Course");
  m_typeCombo = new QComboBox();
  m_typeCombo->addItem("PDF / Textbook", static_cast<int>(CourseType::Pdf));
  m_typeCombo->addItem("Video Course", static_cast<int>(CourseType::Video));
  m_typeCombo->addItem("General Study", static_cast<int>(CourseType::General));

  form->addRow("Title:", m_titleEdit);
  form->addRow("Study Type:", m_typeCombo);
  root->addLayout(form);

  m_fieldsStack = new QStackedWidget();

  // Page 0: PDF
  auto* pdfPage = new QWidget();
  auto* pdfForm = new QFormLayout(pdfPage);
  m_pdfTotalPages = new QSpinBox();
  m_pdfTotalPages->setRange(1, 20000);
  m_pdfTotalPages->setValue(existing && existing->totalPages > 0 ? existing->totalPages : 250);
  m_pdfCurrentPage = new QSpinBox();
  m_pdfCurrentPage->setRange(0, 20000);
  m_pdfCurrentPage->setValue(existing ? existing->currentPage : 0);
  m_pdfSourceEdit = new QLineEdit(existing && existing->type == CourseType::Pdf ? existing->platform : "PDF / Textbook");
  pdfForm->addRow("Total Pages:", m_pdfTotalPages);
  pdfForm->addRow("Current Page:", m_pdfCurrentPage);
  pdfForm->addRow("Source:", m_pdfSourceEdit);

  // Page 1: Video
  auto* vidPage = new QWidget();
  auto* vidForm = new QFormLayout(vidPage);
  m_vidDurationEdit = new QLineEdit(existing ? formatSeconds(existing->totalDurationSeconds) : "10:00:00");
  m_vidProgressEdit = new QLineEdit(existing ? formatSeconds(existing->currentProgressSeconds) : "00:00:00");
  m_vidPlatformEdit = new QLineEdit(existing && existing->type == CourseType::Video ? existing->platform : "YouTube");
  vidForm->addRow("Total Duration:", m_vidDurationEdit);
  vidForm->addRow("Watched So Far:", m_vidProgressEdit);
  vidForm->addRow("Platform:", m_vidPlatformEdit);

  // Page 2: General
  auto* genPage = new QWidget();
  auto* genForm = new QFormLayout(genPage);
  m_genTargetHours = new QDoubleSpinBox();
  m_genTargetHours->setRange(0.0, 500.0);
  m_genTargetHours->setDecimals(1);
  m_genTargetHours->setValue(existing && existing->totalDurationSeconds > 0
                                 ? static_cast<double>(existing->totalDurationSeconds) / 3600.0 : 10.0);
  m_genSubjectEdit = new QLineEdit(existing && existing->type == CourseType::General ? existing->platform : "Problem Solving / Notes");
  genForm->addRow("Target Hours (0 = checklist):", m_genTargetHours);
  genForm->addRow("Subject / Focus:", m_genSubjectEdit);

  m_fieldsStack->addWidget(pdfPage);
  m_fieldsStack->addWidget(vidPage);
  m_fieldsStack->addWidget(genPage);
  root->addWidget(m_fieldsStack);

  const int initialTypeIdx = existing
      ? (existing->type == CourseType::Pdf ? 0 : (existing->type == CourseType::Video ? 1 : 2))
      : 0;
  m_typeCombo->setCurrentIndex(initialTypeIdx);
  m_fieldsStack->setCurrentIndex(initialTypeIdx);

  connect(m_typeCombo, &QComboBox::currentIndexChanged, m_fieldsStack, &QStackedWidget::setCurrentIndex);

  auto* btns = new QHBoxLayout();
  if (m_isEditing) {
    auto* btnDel = new QPushButton("Delete");
    btnDel->setProperty("accent", "rose");
    connect(btnDel, &QPushButton::clicked, this, [this]() {
      if (QMessageBox::question(this, "Delete Material", "Delete this study material and all its milestones?") == QMessageBox::Yes) {
        m_deleteRequested = true;
        accept();
      }
    });
    btns->addWidget(btnDel);
  }
  btns->addStretch();
  auto* btnCancel = new QPushButton("Cancel");
  auto* btnSave = new QPushButton("Save Study Material");
  btnSave->setProperty("primary", true);
  connect(btnCancel, &QPushButton::clicked, this, &QDialog::reject);
  connect(btnSave, &QPushButton::clicked, this, [this]() {
    if (m_titleEdit->text().trimmed().isEmpty()) {
      QMessageBox::warning(this, "Validation", "Please enter a title.");
      return;
    }
    accept();
  });
  btns->addWidget(btnCancel);
  btns->addWidget(btnSave);
  root->addLayout(btns);
}

Course CourseDialog::buildCourse() const {
  Course c = m_baseCourse;
  const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
  const QString nowIso = QDateTime::currentDateTimeUtc().toString(Qt::ISODateWithMs);
  if (!m_isEditing) c.id = QString("course_%1").arg(nowMs);
  c.title = m_titleEdit->text().trimmed();
  c.type = static_cast<CourseType>(m_typeCombo->currentData().toInt());
  c.manualEditAt = nowMs;
  c.lastUpdated = nowIso;

  if (c.type == CourseType::Pdf) {
    c.totalPages = qMax(1, m_pdfTotalPages->value());
    c.currentPage = qBound(0, m_pdfCurrentPage->value(), c.totalPages);
    c.platform = m_pdfSourceEdit->text().trimmed();
    if (!m_isEditing && c.tasks.isEmpty()) {
      c.tasks = {
          {QString("t_%1_1").arg(nowMs), "Part 1 - Foundations & Setup", "", 0, 1, c.currentPage > 1, ""},
          {QString("t_%1_2").arg(nowMs), "Part 2 - Core Concepts", "", 0, qMax(2, static_cast<int>(std::llround(c.totalPages * 0.33))), false, ""},
          {QString("t_%1_3").arg(nowMs), "Part 3 - Practice & Summary", "", 0, qMax(3, static_cast<int>(std::llround(c.totalPages * 0.66))), false, ""},
      };
    } else {
      for (int i = 0; i < c.tasks.size(); ++i) {
        if (c.tasks[i].pageNumber > c.totalPages) {
          c.tasks[i].pageNumber = qBound(1, static_cast<int>(std::llround((static_cast<double>(i + 1) / (c.tasks.size() + 1)) * c.totalPages)), c.totalPages);
        }
        if (c.tasks[i].pageNumber > 0 && c.tasks[i].pageNumber <= c.currentPage && !c.tasks[i].completed) {
          c.tasks[i].completed = true;
          c.tasks[i].completedAt = nowIso;
        }
      }
      c.allowTaskEdit = true;
    }
  } else if (c.type == CourseType::General) {
    c.totalDurationSeconds = static_cast<qint64>(std::llround(m_genTargetHours->value() * 3600.0));
    c.platform = m_genSubjectEdit->text().trimmed();
    if (!m_isEditing && c.tasks.isEmpty()) {
      c.tasks = {
          {QString("t_%1_1").arg(nowMs), "Review key concepts & definitions", "", 0, 0, false, ""},
          {QString("t_%1_2").arg(nowMs), "Practice exercises / problem set", "", 0, 0, false, ""},
          {QString("t_%1_3").arg(nowMs), "Self-test with Active Recall", "", 0, 0, false, ""},
      };
    }
  } else {
    c.totalDurationSeconds = qMax<qint64>(60, parseTimestamp(m_vidDurationEdit->text()));
    c.currentProgressSeconds = qMin(c.totalDurationSeconds, parseTimestamp(m_vidProgressEdit->text()));
    c.platform = m_vidPlatformEdit->text().trimmed();
    if (!m_isEditing && c.tasks.isEmpty()) {
      c.tasks = {
          {QString("t_%1_1").arg(nowMs), "00:00:00 - Introduction", "00:00:00", 0, 0, c.currentProgressSeconds > 0, ""},
          {QString("t_%1_2").arg(nowMs), formatSeconds(c.totalDurationSeconds / 2) + " - Core Modules", formatSeconds(c.totalDurationSeconds / 2), c.totalDurationSeconds / 2, 0, false, ""},
      };
    }
  }
  return c;
}

} // namespace deepstudy
