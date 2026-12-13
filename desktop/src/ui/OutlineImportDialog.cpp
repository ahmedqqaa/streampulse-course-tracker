#include "ui/OutlineImportDialog.h"

#include "core/FormatUtils.h"
#include <QHBoxLayout>
#include <QPushButton>
#include <QVBoxLayout>

namespace deepstudy {

OutlineImportDialog::OutlineImportDialog(const Course& course, const QString& serverUrl, QWidget* parent)
    : QDialog(parent), m_courseType(course.type) {
  setWindowTitle("Import Chapters & Study Outline");
  resize(540, 440);
  m_fetcher = new YouTubeFetcher(this);

  auto* root = new QVBoxLayout(this);
  m_tabs = new QTabWidget();

  // Tab 1: YouTube URL Fetch
  auto* ytTab = new QWidget();
  auto* ytLay = new QVBoxLayout(ytTab);
  auto* urlRow = new QHBoxLayout();
  m_urlEdit = new QLineEdit();
  m_urlEdit->setPlaceholderText("https://www.youtube.com/watch?v=...");
  auto* btnFetch = new QPushButton("Fetch Info");
  btnFetch->setProperty("primary", true);
  urlRow->addWidget(m_urlEdit, 1);
  urlRow->addWidget(btnFetch);

  m_fetchStatusLbl = new QLabel("Paste a YouTube course URL to auto-extract title, duration & timestamp chapters.");
  m_fetchStatusLbl->setWordWrap(true);
  m_applyMetaChk = new QCheckBox("Also update course title & total duration");
  m_applyMetaChk->setChecked(true);

  auto* btnApplyYt = new QPushButton("Apply YouTube Chapters");
  btnApplyYt->setProperty("accent", "emerald");
  btnApplyYt->setEnabled(false);

  ytLay->addLayout(urlRow);
  ytLay->addWidget(m_applyMetaChk);
  ytLay->addWidget(m_fetchStatusLbl, 1);
  ytLay->addWidget(btnApplyYt);

  // Tab 2: Manual Paste
  auto* manTab = new QWidget();
  auto* manLay = new QVBoxLayout(manTab);
  m_rawOutlineEdit = new QPlainTextEdit();
  m_rawOutlineEdit->setPlaceholderText(
      course.type == CourseType::Pdf
          ? "Page 1 - Chapter 1: Introduction\nPage 28 - Chapter 2: Core Theory\nPage 56 - Chapter 3: Summary"
          : course.type == CourseType::General
          ? "Review Lecture Notes\nComplete Problem Set 1\nVerify with Active Recall"
          : "00:00:00 - Introduction\n01:15:30 - Fundamentals");

  auto* manTools = new QHBoxLayout();
  auto* btnSample = new QPushButton("Load Sample");
  m_previewCountLbl = new QLabel("Found 0 items");
  auto* btnApplyMan = new QPushButton("Import Outline");
  btnApplyMan->setProperty("primary", true);
  manTools->addWidget(btnSample);
  manTools->addWidget(m_previewCountLbl, 1);
  manTools->addWidget(btnApplyMan);

  manLay->addWidget(m_rawOutlineEdit, 1);
  manLay->addLayout(manTools);

  m_tabs->addTab(ytTab, "YouTube URL Fetch");
  m_tabs->addTab(manTab, "Paste Chapters / Outline");
  if (course.type != CourseType::Video) m_tabs->setCurrentIndex(1);

  root->addWidget(m_tabs);

  connect(btnFetch, &QPushButton::clicked, this, [this, serverUrl]() {
    m_fetchStatusLbl->setText("Fetching YouTube metadata...");
    m_fetcher->fetch(m_urlEdit->text(), serverUrl);
  });
  connect(m_fetcher, &YouTubeFetcher::fetched, this, [this, btnApplyYt](const YouTubeDetails& details, const QString& err) {
    if (!err.isEmpty()) {
      m_fetchStatusLbl->setText("Error: " + err);
      btnApplyYt->setEnabled(false);
      return;
    }
    m_fetchedDetails = details;
    m_fetchStatusLbl->setText(QString("<b>%1</b><br/>Duration: %2 • %3 chapters detected")
                                  .arg(details.title.toHtmlEscaped(), details.durationFormatted).arg(details.chapters.size()));
    btnApplyYt->setEnabled(!details.chapters.isEmpty());
  });
  connect(btnApplyYt, &QPushButton::clicked, this, [this]() {
    m_resultTasks = m_fetchedDetails.chapters;
    accept();
  });

  connect(btnSample, &QPushButton::clicked, this, [this]() {
    m_rawOutlineEdit->setPlainText(
        m_courseType == CourseType::Pdf
            ? "Page 1 - Chapter 1: Terminology\nPage 25 - Chapter 2: Core Methods\nPage 60 - Chapter 3: Exercises"
            : m_courseType == CourseType::General
            ? "Read summary notes\nSolve Problem Set 1\nRun Active Recall"
            : "00:00:00 - Introduction\n01:30:00 - Deep Dive\n03:00:00 - Project");
  });
  connect(m_rawOutlineEdit, &QPlainTextEdit::textChanged, this, [this]() {
    const int n = m_courseType == CourseType::Video
        ? parseYouTubeChapters(m_rawOutlineEdit->toPlainText()).size()
        : parseStudyOutline(m_rawOutlineEdit->toPlainText(), m_courseType).size();
    m_previewCountLbl->setText(QString("Found %1 items").arg(n));
  });
  connect(btnApplyMan, &QPushButton::clicked, this, [this]() {
    m_resultTasks = m_courseType == CourseType::Video
        ? parseYouTubeChapters(m_rawOutlineEdit->toPlainText())
        : parseStudyOutline(m_rawOutlineEdit->toPlainText(), m_courseType);
    if (!m_resultTasks.isEmpty()) accept();
  });
}

} // namespace deepstudy
