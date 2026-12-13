#include "ui/ScreenshotOcrDialog.h"
#include "ai/FrameMetrics.h"
#include "ai/NativeOcrEngine.h"
#include "ai/OcrParser.h"
#include "ai/OllamaClient.h"
#include "ai/ScreenCaptureService.h"
#include "core/FormatUtils.h"
#include <QApplication>
#include <QClipboard>
#include <QFileDialog>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QKeyEvent>
#include <QMouseEvent>
#include <QPainter>
#include <QPen>
#include <QVBoxLayout>
#include <QtConcurrent>

namespace deepstudy {

class CropCanvasWidget : public QWidget {
  Q_OBJECT
public:
  explicit CropCanvasWidget(QWidget* parent = nullptr) : QWidget(parent) {
    setMinimumSize(540, 290);
    setMouseTracking(true);
  }

  void setImage(const QImage& img) {
    m_image = img;
    m_normSelection = QRectF(0.0, 0.0, 1.0, 1.0);
    update();
  }

  void setNormalizedSelection(const QRectF& rect) {
    m_normSelection = rect.intersected(QRectF(0.0, 0.0, 1.0, 1.0));
    update();
  }

  QRect pixelSelectionRect() const {
    if (m_image.isNull()) return {};
    const QRectF r = m_normSelection.normalized();
    if (r.width() < 0.02 || r.height() < 0.02) {
      return m_image.rect();
    }
    return QRect(qRound(r.left() * m_image.width()),
                 qRound(r.top() * m_image.height()),
                 qMax(8, qRound(r.width() * m_image.width())),
                 qMax(8, qRound(r.height() * m_image.height())))
      .intersected(m_image.rect());
  }

protected:
  void paintEvent(QPaintEvent*) override {
    QPainter p(this);
    p.fillRect(rect(), QColor("#090e1c"));

    if (m_image.isNull()) {
      p.setPen(QColor("#64748b"));
      p.drawText(rect(), Qt::AlignCenter,
                 "Load a screenshot file, press Ctrl+V to paste, or click Capture Screen.\n"
                 "Drag anywhere on the preview to box a PDF page counter or timestamp.");
      return;
    }

    m_drawRect = computeFitRect();
    p.drawImage(m_drawRect, m_image);

    const QRectF sel(
      m_drawRect.left() + m_normSelection.left() * m_drawRect.width(),
      m_drawRect.top() + m_normSelection.top() * m_drawRect.height(),
      m_normSelection.width() * m_drawRect.width(),
      m_normSelection.height() * m_drawRect.height());

    // Dim outside crop rectangle
    p.setBrush(QColor(7, 10, 19, 130));
    p.setPen(Qt::NoPen);
    p.drawRect(QRectF(m_drawRect.left(), m_drawRect.top(), m_drawRect.width(), sel.top() - m_drawRect.top()));
    p.drawRect(QRectF(m_drawRect.left(), sel.bottom(), m_drawRect.width(), m_drawRect.bottom() - sel.bottom()));
    p.drawRect(QRectF(m_drawRect.left(), sel.top(), sel.left() - m_drawRect.left(), sel.height()));
    p.drawRect(QRectF(sel.right(), sel.top(), m_drawRect.right() - sel.right(), sel.height()));

    p.setBrush(Qt::NoBrush);
    p.setPen(QPen(QColor("#22d3ee"), 2, Qt::SolidLine));
    p.drawRect(sel);
  }

  void mousePressEvent(QMouseEvent* ev) override {
    if (m_image.isNull() || m_drawRect.isEmpty()) return;
    if (ev->button() == Qt::LeftButton && m_drawRect.contains(ev->position())) {
      m_dragging = true;
      m_dragStart = toNormalized(ev->position());
      m_normSelection = QRectF(m_dragStart, m_dragStart);
      update();
    }
  }

  void mouseMoveEvent(QMouseEvent* ev) override {
    if (!m_dragging || m_drawRect.isEmpty()) return;
    const QPointF cur = toNormalized(ev->position());
    m_normSelection = QRectF(m_dragStart, cur).normalized();
    update();
  }

  void mouseReleaseEvent(QMouseEvent* ev) override {
    if (ev->button() == Qt::LeftButton && m_dragging) {
      m_dragging = false;
      if (m_normSelection.width() < 0.02 || m_normSelection.height() < 0.02) {
        m_normSelection = QRectF(0.0, 0.0, 1.0, 1.0);
      }
      update();
    }
  }

private:
  QRectF computeFitRect() const {
    const QSizeF target = QSizeF(m_image.size()).scaled(size() - QSize(16, 16), Qt::KeepAspectRatio);
    const double x = (width() - target.width()) * 0.5;
    const double y = (height() - target.height()) * 0.5;
    return QRectF(x, y, target.width(), target.height());
  }

  QPointF toNormalized(const QPointF& pt) const {
    const double nx = qBound(0.0, (pt.x() - m_drawRect.left()) / qMax(1.0, m_drawRect.width()), 1.0);
    const double ny = qBound(0.0, (pt.y() - m_drawRect.top()) / qMax(1.0, m_drawRect.height()), 1.0);
    return {nx, ny};
  }

  QImage m_image;
  QRectF m_drawRect;
  QRectF m_normSelection{0.0, 0.0, 1.0, 1.0};
  bool m_dragging = false;
  QPointF m_dragStart;
};

ScreenshotOcrDialog::ScreenshotOcrDialog(const QList<Course>& courses,
                                         const QString& activeCourseId,
                                         OllamaClient* ollama,
                                         QWidget* parent)
  : QDialog(parent), m_courses(courses), m_ollama(ollama) {
  setWindowTitle("DeepStudy — Screenshot & Toolbar OCR");
  setMinimumSize(680, 620);

  auto* root = new QVBoxLayout(this);
  root->setSpacing(10);

  auto* header = new QLabel("Extract progress directly from a PDF reader toolbar or video player bar");
  header->setProperty("heading", true);
  root->addWidget(header);

  m_courseCombo = new QComboBox;
  int activeIdx = 0;
  for (int i = 0; i < m_courses.size(); ++i) {
    const auto& c = m_courses[i];
    m_courseCombo->addItem(QString("%1 (%2)").arg(c.title, courseTypeToString(c.type).toUpper()), c.id);
    if (c.id == activeCourseId) activeIdx = i;
  }
  if (!m_courses.isEmpty()) m_courseCombo->setCurrentIndex(activeIdx);
  connect(m_courseCombo, &QComboBox::currentIndexChanged, this, &ScreenshotOcrDialog::updateModeFields);
  root->addWidget(m_courseCombo);

  auto* sourceRow = new QHBoxLayout;
  auto* fileBtn = new QPushButton("Open Image...");
  auto* pasteBtn = new QPushButton("Paste Clipboard (Ctrl+V)");
  auto* capBtn = new QPushButton("Capture Primary Screen");
  connect(fileBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::loadFromFile);
  connect(pasteBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::pasteFromClipboard);
  connect(capBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::capturePrimaryScreen);
  sourceRow->addWidget(fileBtn);
  sourceRow->addWidget(pasteBtn);
  sourceRow->addWidget(capBtn);
  root->addLayout(sourceRow);

  m_canvas = new CropCanvasWidget;
  root->addWidget(m_canvas, 1);

  auto* presetRow = new QHBoxLayout;
  auto* topBtn = new QPushButton("Preset: Top PDF Toolbar");
  auto* botBtn = new QPushButton("Preset: Bottom Video Bar");
  auto* fullBtn = new QPushButton("Preset: Full Screenshot");
  m_scanBtn = new QPushButton("Scan Crop with Native OCR");
  m_scanBtn->setProperty("accent", "cyan");
  m_scanBtn->setEnabled(false);

  connect(topBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::presetTopToolbar);
  connect(botBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::presetBottomPlayer);
  connect(fullBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::presetFullImage);
  connect(m_scanBtn, &QPushButton::clicked, this, &ScreenshotOcrDialog::runNativeOcr);

  presetRow->addWidget(topBtn);
  presetRow->addWidget(botBtn);
  presetRow->addWidget(fullBtn);
  presetRow->addStretch();
  presetRow->addWidget(m_scanBtn);
  root->addLayout(presetRow);

  m_statusLbl = new QLabel("No screenshot loaded yet.");
  m_statusLbl->setProperty("muted", true);
  root->addWidget(m_statusLbl);

  m_rawTextLbl = new QLabel;
  m_rawTextLbl->setWordWrap(true);
  m_rawTextLbl->setProperty("muted", true);
  root->addWidget(m_rawTextLbl);

  auto* form = new QFormLayout;
  m_pageSpin = new QSpinBox;
  m_pageSpin->setRange(1, 50000);
  m_pageSpin->setValue(1);

  m_timestampEdit = new QLineEdit("00:00:00");
  connect(m_timestampEdit, &QLineEdit::textChanged, this, [this](const QString& txt) {
    m_detectedSec = parseTimestamp(txt);
  });

  m_minutesSpin = new QSpinBox;
  m_minutesSpin->setRange(0, 600);
  m_minutesSpin->setValue(15);
  m_minutesSpin->setSuffix(" min");

  m_noteEdit = new QLineEdit;
  m_noteEdit->setPlaceholderText("Optional session note...");

  form->addRow("Detected Page (PDF):", m_pageSpin);
  form->addRow("Detected Timestamp (Video):", m_timestampEdit);
  form->addRow("Study Time to Credit:", m_minutesSpin);
  form->addRow("Note:", m_noteEdit);
  root->addLayout(form);

  auto* btnRow = new QHBoxLayout;
  btnRow->addStretch();
  auto* cancelBtn = new QPushButton("Cancel");
  m_applyBtn = new QPushButton("Apply Progress");
  m_applyBtn->setProperty("primary", true);
  connect(cancelBtn, &QPushButton::clicked, this, &QDialog::reject);
  connect(m_applyBtn, &QPushButton::clicked, this, &QDialog::accept);
  btnRow->addWidget(cancelBtn);
  btnRow->addWidget(m_applyBtn);
  root->addLayout(btnRow);

  updateModeFields();
}

QString ScreenshotOcrDialog::selectedCourseId() const {
  return m_courseCombo ? m_courseCombo->currentData().toString() : QString{};
}

const Course* ScreenshotOcrDialog::currentCourse() const {
  const QString cid = selectedCourseId();
  for (const auto& c : m_courses) {
    if (c.id == cid) return &c;
  }
  return nullptr;
}

void ScreenshotOcrDialog::updateModeFields() {
  const Course* c = currentCourse();
  m_isPdf = (c && c->type == CourseType::Pdf);
  m_pageSpin->setEnabled(m_isPdf);
  m_timestampEdit->setEnabled(!m_isPdf);
  if (c && m_isPdf && c->currentPage > 0) {
    m_pageSpin->setValue(c->currentPage);
  } else if (c && !m_isPdf && c->currentProgressSeconds > 0) {
    m_detectedSec = c->currentProgressSeconds;
    m_timestampEdit->setText(formatSeconds(c->currentProgressSeconds, true));
  }
}

void ScreenshotOcrDialog::keyPressEvent(QKeyEvent* event) {
  if (event->matches(QKeySequence::Paste)) {
    pasteFromClipboard();
    return;
  }
  QDialog::keyPressEvent(event);
}

void ScreenshotOcrDialog::setSourceImage(const QImage& img, const QString& label) {
  if (img.isNull()) {
    m_statusLbl->setText("Clipboard or file did not contain a valid image.");
    return;
  }
  m_sourceImage = img;
  m_canvas->setImage(img);
  m_scanBtn->setEnabled(true);
  m_statusLbl->setText(QString("%1 (%2x%3) — drag to select crop box or pick a preset, then click Scan.")
                         .arg(label)
                         .arg(img.width())
                         .arg(img.height()));
  if (m_isPdf) presetTopToolbar();
  else presetBottomPlayer();
}

void ScreenshotOcrDialog::loadFromFile() {
  const QString path = QFileDialog::getOpenFileName(
    this, "Open Study Screenshot", {}, "Images (*.png *.jpg *.jpeg *.webp *.bmp)");
  if (path.isEmpty()) return;
  QImage img(path);
  setSourceImage(img, "Loaded image");
}

void ScreenshotOcrDialog::pasteFromClipboard() {
  const QImage img = QApplication::clipboard()->image();
  setSourceImage(img, "Pasted clipboard image");
}

void ScreenshotOcrDialog::capturePrimaryScreen() {
  const QImage img = ScreenCaptureService::captureScreen(0);
  setSourceImage(img, "Captured primary screen");
}

void ScreenshotOcrDialog::presetTopToolbar() {
  m_canvas->setNormalizedSelection(QRectF(0.05, 0.0, 0.90, 0.14));
}

void ScreenshotOcrDialog::presetBottomPlayer() {
  m_canvas->setNormalizedSelection(QRectF(0.02, 0.78, 0.96, 0.20));
}

void ScreenshotOcrDialog::presetFullImage() {
  m_canvas->setNormalizedSelection(QRectF(0.0, 0.0, 1.0, 1.0));
}

void ScreenshotOcrDialog::runNativeOcr() {
  if (m_sourceImage.isNull()) return;
  const QRect cropRect = m_canvas->pixelSelectionRect();
  const Course* c = currentCourse();
  const bool pdfMode = m_isPdf;
  const int expectedTotal = c ? c->totalPages : 0;

  m_scanBtn->setEnabled(false);
  m_statusLbl->setText("Running multi-pass Native OCR...");

  const QImage sourceCopy = m_sourceImage;
  auto future = QtConcurrent::run([sourceCopy, cropRect, pdfMode, expectedTotal]() -> OcrScanResult {
    const double lum = regionAverageLuminance(sourceCopy, cropRect);
    const PreprocessMode primaryMode = (lum < 115.0) ? PreprocessMode::InvertContrast : PreprocessMode::Contrast;
    const QImage firstPass = preprocessCrop(sourceCopy, cropRect, 2.5, primaryMode);
    if (pdfMode) {
      OcrScanResult res = NativeOcrEngine::instance().recognizePdfCrop(firstPass, expectedTotal);
      if (!res.pageInfo.valid()) {
        const QImage binPass = preprocessCrop(sourceCopy, cropRect, 3.0, PreprocessMode::Binary);
        OcrScanResult alt = NativeOcrEngine::instance().recognizePdfCrop(binPass, expectedTotal);
        if (alt.pageInfo.valid()) return alt;
      }
      return res;
    }

    OcrScanResult res = NativeOcrEngine::instance().recognizeVideoCrop(firstPass);
    if (res.currentTimestamp.isEmpty()) {
      const QImage altPass = preprocessCrop(sourceCopy, cropRect, 2.5,
                                            primaryMode == PreprocessMode::InvertContrast
                                              ? PreprocessMode::Contrast
                                              : PreprocessMode::InvertContrast);
      OcrScanResult alt = NativeOcrEngine::instance().recognizeVideoCrop(altPass);
      if (!alt.currentTimestamp.isEmpty()) return alt;
    }
    return res;
  });

  auto* watcher = new QFutureWatcher<OcrScanResult>(this);
  connect(watcher, &QFutureWatcher<OcrScanResult>::finished, this, [this, watcher, pdfMode]() {
    const OcrScanResult res = watcher->result();
    watcher->deleteLater();
    m_scanBtn->setEnabled(true);

    m_rawTextLbl->setText(res.rawText.isEmpty() ? "OCR Raw: <empty>"
                                                : QString("OCR Raw: %1").arg(res.rawText.left(180)));
    if (pdfMode) {
      if (res.pageInfo.valid()) {
        m_pageSpin->setValue(res.pageInfo.pageNumber);
        m_statusLbl->setText(QString("Detected Page %1 (confidence: %2)")
                               .arg(res.pageInfo.pageNumber)
                               .arg(res.pageInfo.confidence));
      } else {
        m_statusLbl->setText("Could not parse a clear page number from that crop — tighten box around page indicator.");
      }
    } else {
      if (!res.currentTimestamp.isEmpty()) {
        m_detectedSec = parseTimestamp(res.currentTimestamp);
        m_timestampEdit->setText(formatSeconds(m_detectedSec, true));
        m_statusLbl->setText(QString("Detected timestamp: %1 (%2s)")
                               .arg(res.currentTimestamp)
                               .arg(m_detectedSec));
      } else {
        m_statusLbl->setText("No timestamp found in crop — try boxing only the player bar.");
      }
    }
  });
  watcher->setFuture(future);
}

} // namespace deepstudy

#include "ScreenshotOcrDialog.moc"
