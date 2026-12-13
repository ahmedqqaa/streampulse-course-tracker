#include "ui/QuickLogDialog.h"

#include <QFormLayout>
#include <QHBoxLayout>
#include <QPushButton>
#include <QVBoxLayout>

namespace deepstudy {

QuickLogDialog::QuickLogDialog(const QList<Course>& courses, const QString& activeCourseId, QWidget* parent)
    : QDialog(parent) {
  setWindowTitle("Quick Log Study Session");
  setMinimumWidth(400);

  auto* root = new QVBoxLayout(this);
  auto* form = new QFormLayout();

  m_courseCombo = new QComboBox();
  int selIdx = 0;
  for (int i = 0; i < courses.size(); ++i) {
    m_courseCombo->addItem(courses[i].title, courses[i].id);
    if (courses[i].id == activeCourseId) selIdx = i;
  }
  m_courseCombo->setCurrentIndex(selIdx);

  m_modeCombo = new QComboBox();
  m_modeCombo->addItem("Reading PDF / Book", "reading");
  m_modeCombo->addItem("Problem Solving", "problem_solving");
  m_modeCombo->addItem("Note Taking", "note_taking");
  m_modeCombo->addItem("Video Lecture", "video");
  m_modeCombo->addItem("Focused Study", "general");

  m_minutesSpin = new QSpinBox();
  m_minutesSpin->setRange(0, 600);
  m_minutesSpin->setValue(30);

  m_pagesSpin = new QSpinBox();
  m_pagesSpin->setRange(0, 2000);
  m_pagesSpin->setValue(0);

  m_notesEdit = new QLineEdit();
  m_notesEdit->setPlaceholderText("What did you study or practice?");

  form->addRow("Study Item:", m_courseCombo);
  form->addRow("Study Mode:", m_modeCombo);
  form->addRow("Minutes:", m_minutesSpin);
  form->addRow("Pages Read:", m_pagesSpin);
  form->addRow("Notes:", m_notesEdit);
  root->addLayout(form);

  auto* btns = new QHBoxLayout();
  btns->addStretch();
  auto* cancel = new QPushButton("Cancel");
  auto* save = new QPushButton("Log Session");
  save->setProperty("accent", "emerald");
  connect(cancel, &QPushButton::clicked, this, &QDialog::reject);
  connect(save, &QPushButton::clicked, this, &QDialog::accept);
  btns->addWidget(cancel);
  btns->addWidget(save);
  root->addLayout(btns);
}

QString QuickLogDialog::selectedCourseId() const {
  return m_courseCombo->currentData().toString();
}

QString QuickLogDialog::studyMode() const {
  return m_modeCombo->currentData().toString();
}

} // namespace deepstudy
