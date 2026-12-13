#include "ui/PdfWorkspaceView.h"
#include "core/DataStore.h"
#include "core/FormatUtils.h"
#include "core/StudyTimer.h"
#include <QFileDialog>
#include <QFileInfo>
#include <QFrame>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QPdfPageNavigator>
#include <QSplitter>
#include <QVBoxLayout>

namespace deepstudy {

PdfWorkspaceView::PdfWorkspaceView(DataStore* store, StudyTimer* timer, QWidget* parent)
  : QWidget(parent), m_store(store), m_timer(timer) {
  m_doc = new QPdfDocument(this);
  m_pdfView = new QPdfView(this);
  m_pdfView->setDocument(m_doc);
  m_pdfView->setPageMode(QPdfView::PageMode::MultiPage);
  m_pdfView->setZoomMode(QPdfView::ZoomMode::FitToWidth);
  m_pdfView->setStyleSheet("QPdfView { background-color: #090e1c; border: 1px solid #1c2742; border-radius: 10px; }");

  auto* root = new QVBoxLayout(this);
  root->setContentsMargins(12, 12, 12, 12);
  root->setSpacing(10);

  // TOP CONTROL BAR
  auto* topBar = new QFrame;
  topBar->setProperty("card", true);
  auto* topLay = new QHBoxLayout(topBar);
  topLay->setContentsMargins(12, 10, 12, 10);

  auto* openBtn = new QPushButton("Open PDF File...");
  openBtn->setProperty("primary", true);
  connect(openBtn, &QPushButton::clicked, this, &PdfWorkspaceView::openPdfFile);

  auto* prevBtn = new QPushButton("Prev");
  auto* nextBtn = new QPushButton("Next");
  m_pageSpin = new QSpinBox;
  m_pageSpin->setRange(1, 1);
  m_pageTotalLbl = new QLabel("/ 0 pages");
  m_pageTotalLbl->setProperty("muted", true);

  connect(prevBtn, &QPushButton::clicked, this, &PdfWorkspaceView::onPrevPage);
  connect(nextBtn, &QPushButton::clicked, this, &PdfWorkspaceView::onNextPage);
  connect(m_pageSpin, qOverload<int>(&QSpinBox::valueChanged), this, &PdfWorkspaceView::onPageSpinChanged);

  auto* zoomOutBtn = new QPushButton("-");
  zoomOutBtn->setMaximumWidth(36);
  auto* zoomInBtn = new QPushButton("+");
  zoomInBtn->setMaximumWidth(36);
  auto* fitBtn = new QPushButton("Fit Width");
  connect(zoomOutBtn, &QPushButton::clicked, this, [this]() {
    m_pdfView->setZoomMode(QPdfView::ZoomMode::Custom);
    m_pdfView->setZoomFactor(qMax(0.4, m_pdfView->zoomFactor() - 0.15));
  });
  connect(zoomInBtn, &QPushButton::clicked, this, [this]() {
    m_pdfView->setZoomMode(QPdfView::ZoomMode::Custom);
    m_pdfView->setZoomFactor(qMin(4.0, m_pdfView->zoomFactor() + 0.15));
  });
  connect(fitBtn, &QPushButton::clicked, this, [this]() {
    m_pdfView->setZoomMode(QPdfView::ZoomMode::FitToWidth);
  });

  m_timerLbl = new QLabel("00:25:00");
  m_timerLbl->setStyleSheet("color:#22d3ee; font-weight:800; font-size:15px;");
  m_timerToggleBtn = new QPushButton("Start Timer");
  m_timerToggleBtn->setProperty("accent", "emerald");
  connect(m_timerToggleBtn, &QPushButton::clicked, m_timer, &StudyTimer::toggle);

  auto* saveBtn = new QPushButton("Save Bookmark & Study Time");
  saveBtn->setProperty("accent", "cyan");
  connect(saveBtn, &QPushButton::clicked, this, &PdfWorkspaceView::saveCheckpoint);

  topLay->addWidget(openBtn);
  topLay->addSpacing(8);
  topLay->addWidget(prevBtn);
  topLay->addWidget(m_pageSpin);
  topLay->addWidget(m_pageTotalLbl);
  topLay->addWidget(nextBtn);
  topLay->addSpacing(8);
  topLay->addWidget(zoomOutBtn);
  topLay->addWidget(fitBtn);
  topLay->addWidget(zoomInBtn);
  topLay->addStretch();
  topLay->addWidget(m_timerLbl);
  topLay->addWidget(m_timerToggleBtn);
  topLay->addWidget(saveBtn);
  root->addWidget(topBar);

  // MAIN WORKSPACE SPLITTER
  auto* splitter = new QSplitter(Qt::Horizontal);
  splitter->addWidget(m_pdfView);

  auto* sideCard = new QFrame;
  sideCard->setProperty("card", true);
  sideCard->setMaximumWidth(360);
  auto* sideLay = new QVBoxLayout(sideCard);
  sideLay->setContentsMargins(14, 14, 14, 14);
  sideLay->setSpacing(10);

  auto* sideHdr = new QLabel("Active PDF Course");
  sideHdr->setProperty("heading", true);
  m_courseLbl = new QLabel("None");
  m_courseLbl->setWordWrap(true);
  m_docFileLbl = new QLabel("No PDF loaded yet — click Open PDF File to read natively inside DeepStudy.");
  m_docFileLbl->setProperty("muted", true);
  m_docFileLbl->setWordWrap(true);
  m_checkpointLbl = new QLabel("Saved Bookmark: Page 0 / 0");
  m_checkpointLbl->setStyleSheet("color:#34d399; font-weight:700;");

  auto* notesHdr = new QLabel("Reading Notes");
  notesHdr->setProperty("heading", true);
  m_notesEdit = new QPlainTextEdit;
  m_notesEdit->setPlaceholderText("Write summary points from this reading session...");

  sideLay->addWidget(sideHdr);
  sideLay->addWidget(m_courseLbl);
  sideLay->addWidget(m_docFileLbl);
  sideLay->addWidget(m_checkpointLbl);
  sideLay->addSpacing(6);
  sideLay->addWidget(notesHdr);
  sideLay->addWidget(m_notesEdit, 1);

  splitter->addWidget(sideCard);
  splitter->setStretchFactor(0, 7);
  splitter->setStretchFactor(1, 3);
  root->addWidget(splitter, 1);

  connect(m_pdfView->pageNavigator(), &QPdfPageNavigator::currentPageChanged, this, [this](int zeroIdx) {
    if (m_doc->pageCount() <= 0) return;
    m_syncingPage = true;
    m_pageSpin->setValue(zeroIdx + 1);
    m_syncingPage = false;
  });

  connect(m_doc, &QPdfDocument::statusChanged, this, [this](QPdfDocument::Status st) {
    if (st != QPdfDocument::Status::Ready) return;
    const int total = qMax(1, m_doc->pageCount());
    m_syncingPage = true;
    m_pageSpin->setRange(1, total);
    m_syncingPage = false;
    m_pageTotalLbl->setText(QString("/ %1 pages").arg(total));

    Course* active = m_store->activeCourse();
    int jumpPage = 1;
    if (active && active->type == CourseType::Pdf) {
      if (active->totalPages <= 0) {
        active->totalPages = total;
        m_store->saveLocal();
      }
      if (active->currentPage >= 1 && active->currentPage <= total) {
        jumpPage = active->currentPage;
      }
    }
    m_pdfView->pageNavigator()->jump(jumpPage - 1, QPointF());
    m_syncingPage = true;
    m_pageSpin->setValue(jumpPage);
    m_syncingPage = false;
    emit statusNotification(QString("Loaded PDF (%1 pages) at page %2.").arg(total).arg(jumpPage), "info");
  });

  auto updateTimerUi = [this]() {
    m_timerLbl->setText(formatSeconds(m_timer->displaySeconds(), true));
    m_timerToggleBtn->setText(m_timer->isRunning() ? "Pause Timer" : "Start Timer");
  };
  connect(m_timer, &StudyTimer::ticked, this, updateTimerUi);
  connect(m_timer, &StudyTimer::stateChanged, this, updateTimerUi);

  refresh();
  updateTimerUi();
}

void PdfWorkspaceView::refresh() {
  const Course* c = m_store->activeCourse();
  if (!c) {
    m_courseLbl->setText("No active course selected.");
    m_checkpointLbl->setText("Saved Bookmark: --");
    return;
  }

  m_courseLbl->setText(QString("%1 (%2)").arg(c->title, courseTypeToString(c->type).toUpper()));
  if (c->type == CourseType::Pdf) {
    m_checkpointLbl->setText(QString("Saved Bookmark: Page %1 / %2").arg(c->currentPage).arg(c->totalPages));
  } else {
    m_checkpointLbl->setText(QString("Course Progress: %1").arg(formatSeconds(c->currentProgressSeconds, true)));
  }
  if (m_notesEdit->toPlainText() != c->notes) {
    m_notesEdit->setPlainText(c->notes);
  }
}

void PdfWorkspaceView::openPdfFile() {
  const QString path = QFileDialog::getOpenFileName(this, "Open PDF Study Document", {}, "PDF Files (*.pdf)");
  if (path.isEmpty()) return;
  loadPdfPath(path);
}

void PdfWorkspaceView::loadPdfPath(const QString& path) {
  const auto err = m_doc->load(path);
  if (err != QPdfDocument::Error::None && err != QPdfDocument::Error::DataNotYetAvailable) {
    QMessageBox::warning(this, "Could Not Open PDF", QString("Failed to load %1").arg(path));
    return;
  }
  m_loadedFilePath = path;
  m_docFileLbl->setText(QString("Document: %1").arg(QFileInfo(path).fileName()));
}

void PdfWorkspaceView::onPrevPage() {
  if (m_doc->pageCount() <= 0) return;
  const int cur = m_pdfView->pageNavigator()->currentPage();
  if (cur > 0) m_pdfView->pageNavigator()->jump(cur - 1, QPointF());
}

void PdfWorkspaceView::onNextPage() {
  if (m_doc->pageCount() <= 0) return;
  const int cur = m_pdfView->pageNavigator()->currentPage();
  if (cur + 1 < m_doc->pageCount()) m_pdfView->pageNavigator()->jump(cur + 1, QPointF());
}

void PdfWorkspaceView::onPageSpinChanged(int oneBasedPage) {
  if (m_syncingPage || m_doc->pageCount() <= 0) return;
  const int target = qBound(0, oneBasedPage - 1, m_doc->pageCount() - 1);
  m_pdfView->pageNavigator()->jump(target, QPointF());
}

void PdfWorkspaceView::saveCheckpoint() {
  Course* c = m_store->activeCourse();
  if (!c) return;

  c->notes = m_notesEdit->toPlainText();
  const int curPage = (m_doc->pageCount() > 0) ? m_pageSpin->value() : c->currentPage;
  const int pagesRead = (c->type == CourseType::Pdf && curPage > c->currentPage) ? (curPage - c->currentPage) : 0;
  const qint64 elapsedSec = m_timer->focusSecondsElapsed();

  if (c->type == CourseType::Pdf && m_doc->pageCount() > 0 && c->totalPages <= 0) {
    c->totalPages = m_doc->pageCount();
  }

  m_store->logStudySession(c->id, elapsedSec, "pdf_reader", "reading",
                           pagesRead, (c->type == CourseType::Pdf ? curPage : -1),
                           QString("PDF Workspace bookmark page %1").arg(curPage));

  if (elapsedSec > 0) m_timer->reset();
  emit statusNotification(
    QString("Saved reading checkpoint at Page %1 (+%2 min logged).")
      .arg(curPage)
      .arg(elapsedSec / 60),
    "success");
}

} // namespace deepstudy
