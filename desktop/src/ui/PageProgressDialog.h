#pragma once

#include "core/Models.h"
#include <QDialog>
#include <QLabel>
#include <QLineEdit>
#include <QSpinBox>

namespace deepstudy {

class PageProgressDialog : public QDialog {
  Q_OBJECT

public:
  explicit PageProgressDialog(const Course& course, int suggestedMinutes = 25, QWidget* parent = nullptr);

  int newPage() const { return m_pageSpin->value(); }
  int minutes() const { return m_minutesSpin->value(); }
  QString note() const { return m_noteEdit->text().trimmed(); }

private:
  int m_oldPage = 0;
  QSpinBox* m_pageSpin = nullptr;
  QSpinBox* m_minutesSpin = nullptr;
  QLineEdit* m_noteEdit = nullptr;
  QLabel* m_deltaLbl = nullptr;
};

} // namespace deepstudy
