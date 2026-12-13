#pragma once

#include "core/Models.h"
#include <QComboBox>
#include <QDialog>
#include <QLineEdit>
#include <QSpinBox>

namespace deepstudy {

class QuickLogDialog : public QDialog {
  Q_OBJECT

public:
  QuickLogDialog(const QList<Course>& courses, const QString& activeCourseId, QWidget* parent = nullptr);

  QString selectedCourseId() const;
  QString studyMode() const;
  int minutes() const { return m_minutesSpin->value(); }
  int pagesRead() const { return m_pagesSpin->value(); }
  QString notes() const { return m_notesEdit->text().trimmed(); }

private:
  QComboBox* m_courseCombo = nullptr;
  QComboBox* m_modeCombo = nullptr;
  QSpinBox* m_minutesSpin = nullptr;
  QSpinBox* m_pagesSpin = nullptr;
  QLineEdit* m_notesEdit = nullptr;
};

} // namespace deepstudy
