#pragma once

#include "core/Models.h"
#include <QComboBox>
#include <QDialog>
#include <QDoubleSpinBox>
#include <QLineEdit>
#include <QSpinBox>
#include <QStackedWidget>

namespace deepstudy {

class CourseDialog : public QDialog {
  Q_OBJECT

public:
  explicit CourseDialog(const Course* existing = nullptr, QWidget* parent = nullptr);

  Course buildCourse() const;
  bool deleteRequested() const { return m_deleteRequested; }

private:
  QLineEdit* m_titleEdit = nullptr;
  QComboBox* m_typeCombo = nullptr;
  QStackedWidget* m_fieldsStack = nullptr;

  // Video fields
  QLineEdit* m_vidDurationEdit = nullptr;
  QLineEdit* m_vidProgressEdit = nullptr;
  QLineEdit* m_vidPlatformEdit = nullptr;

  // PDF fields
  QSpinBox* m_pdfTotalPages = nullptr;
  QSpinBox* m_pdfCurrentPage = nullptr;
  QLineEdit* m_pdfSourceEdit = nullptr;

  // General fields
  QDoubleSpinBox* m_genTargetHours = nullptr;
  QLineEdit* m_genSubjectEdit = nullptr;

  Course m_baseCourse;
  bool m_isEditing = false;
  bool m_deleteRequested = false;
};

} // namespace deepstudy
