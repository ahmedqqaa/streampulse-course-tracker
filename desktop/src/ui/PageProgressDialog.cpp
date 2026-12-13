#include "ui/PageProgressDialog.h"

#include <QFormLayout>
#include <QHBoxLayout>
#include <QPushButton>
#include <QVBoxLayout>

namespace deepstudy {

PageProgressDialog::PageProgressDialog(const Course& course, int suggestedMinutes, QWidget* parent)
    : QDialog(parent), m_oldPage(course.currentPage) {
  setWindowTitle("Update PDF / Book Page");
  setMinimumWidth(380);

  auto* root = new QVBoxLayout(this);
  auto* form = new QFormLayout();

  auto* titleLbl = new QLabel(QString("<b>%1</b> (of %2 pages)").arg(course.title.toHtmlEscaped()).arg(qMax(1, course.totalPages)));
  m_pageSpin = new QSpinBox();
  m_pageSpin->setRange(0, qMax(1, course.totalPages));
  m_pageSpin->setValue(course.currentPage);

  auto* stepRow = new QHBoxLayout();
  for (int step : {5, 10, 20}) {
    auto* btn = new QPushButton(QString("+%1").arg(step));
    connect(btn, &QPushButton::clicked, this, [this, step]() {
      m_pageSpin->setValue(qMin(m_pageSpin->maximum(), m_pageSpin->value() + step));
    });
    stepRow->addWidget(btn);
  }
  stepRow->addWidget(m_pageSpin, 1);

  m_minutesSpin = new QSpinBox();
  m_minutesSpin->setRange(0, 600);
  m_minutesSpin->setValue(suggestedMinutes);

  m_noteEdit = new QLineEdit();
  m_noteEdit->setPlaceholderText("Optional reading note...");

  m_deltaLbl = new QLabel("+0 pages");
  m_deltaLbl->setStyleSheet("color: #38bdf8; font-weight: 700;");

  form->addRow(titleLbl);
  form->addRow("New Page:", stepRow);
  form->addRow("Delta:", m_deltaLbl);
  form->addRow("Minutes Read:", m_minutesSpin);
  form->addRow("Note:", m_noteEdit);
  root->addLayout(form);

  connect(m_pageSpin, &QSpinBox::valueChanged, this, [this](int val) {
    const int d = qMax(0, val - m_oldPage);
    m_deltaLbl->setText(QString("+%1 page%2").arg(d).arg(d != 1 ? "s" : ""));
  });

  auto* btns = new QHBoxLayout();
  btns->addStretch();
  auto* cancel = new QPushButton("Cancel");
  auto* save = new QPushButton("Save Page Progress");
  save->setProperty("primary", true);
  connect(cancel, &QPushButton::clicked, this, &QDialog::reject);
  connect(save, &QPushButton::clicked, this, &QDialog::accept);
  btns->addWidget(cancel);
  btns->addWidget(save);
  root->addLayout(btns);
}

} // namespace deepstudy
