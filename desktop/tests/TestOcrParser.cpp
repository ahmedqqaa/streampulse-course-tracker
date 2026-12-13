#include "ai/FrameMetrics.h"
#include "ai/NativeOcrEngine.h"
#include "ai/OcrParser.h"
#include "core/FormatUtils.h"
#include <QFont>
#include <QImage>
#include <QPainter>
#include <QtTest>

using namespace deepstudy;

class TestOcrParser : public QObject {
  Q_OBJECT

private slots:
  void testExtractPdfPageInfo() {
    auto r1 = extractPdfPageInfo("Adobe Acrobat  Page 13 of 85  Zoom 125%", 85);
    QCOMPARE(r1.pageNumber, 13);
    QCOMPARE(r1.totalPages, 85);
    QCOMPARE(r1.confidence, QString("high"));

    auto r2 = extractPdfPageInfo("  24 / 85  ", 85);
    QCOMPARE(r2.pageNumber, 24);
    QCOMPARE(r2.totalPages, 85);
    QCOMPARE(r2.confidence, QString("high"));

    auto r3 = extractPdfPageInfo("42 / 84", 85);
    QCOMPARE(r3.pageNumber, 42);
    QCOMPARE(r3.confidence, QString("medium"));

    // Reject impossible page number > expectedTotal
    auto rBad = extractPdfPageInfo("Page 999 of 85", 85);
    QVERIFY(!rBad.valid());
  }

  void testExtractTimestampsAndBest() {
    const QString raw = "Course Lecture 00:45:12 / 02:10:00 HD";
    const QStringList ts = extractTimestamps(raw);
    QCOMPARE(ts.size(), 2);
    const QString best = selectBestCurrentTimestamp(ts);
    QCOMPARE(best, QString("00:45:12"));
    QCOMPARE(parseTimestamp(best), qint64(2712));
  }

  void testSpreadsheetFilter() {
    QVERIFY(isSpreadsheetText("Sheet1 SUMIF A1\nB12 C4 D19\nE2 F5 G9"));
    QVERIFY(!isSpreadsheetText("Chapter 4 Rock Mechanics & Stoping"));
  }

  void testDarkToolbarPreprocessAndNativeOcr() {
    // Render crisp white-on-dark toolbar: "13 / 85"
    QImage darkToolbar(320, 64, QImage::Format_RGB32);
    darkToolbar.fill(QColor("#1a1a1a"));
    {
      QPainter p(&darkToolbar);
      p.setPen(QColor("#f8fafc"));
      QFont f;
      f.setStyleHint(QFont::SansSerif);
      f.setPixelSize(28);
      f.setBold(true);
      p.setFont(f);
      p.drawText(darkToolbar.rect(), Qt::AlignCenter, "13 / 85");
    }

    const double lum = regionAverageLuminance(darkToolbar, darkToolbar.rect());
    QVERIFY2(lum > 26.2, "Drawn white text pixels missing from dark toolbar (check headless font availability)");
    QVERIFY2(lum < 110.0, "Dark toolbar background should trigger InvertContrast");

    const QImage inverted = preprocessCrop(darkToolbar, darkToolbar.rect(), 2.0, PreprocessMode::InvertContrast);
    // 320 * 2.0 upscale + 16px padding on left and right = 672px
    QCOMPARE(inverted.width(), 672);
    QVERIFY2(regionAverageLuminance(inverted, inverted.rect()) > 160.0,
             "Inverted toolbar crop should produce dark text on light background");

#if DEEPSTUDY_HAS_TESSERACT
    const OcrScanResult res = NativeOcrEngine::instance().recognizePdfCrop(inverted, 85);
    QVERIFY2(res.pageInfo.valid(), qPrintable("Native OCR failed to parse synthetic dark toolbar: " + res.rawText));
    QCOMPARE(res.pageInfo.pageNumber, 13);

    // Also verify light toolbar with dark text "27 / 85"
    QImage lightToolbar(320, 64, QImage::Format_RGB32);
    lightToolbar.fill(QColor("#ffffff"));
    {
      QPainter p(&lightToolbar);
      p.setPen(QColor("#111827"));
      QFont f;
      f.setStyleHint(QFont::SansSerif);
      f.setPixelSize(28);
      f.setBold(true);
      p.setFont(f);
      p.drawText(lightToolbar.rect(), Qt::AlignCenter, "27 / 85");
    }
    const QImage contrast = preprocessCrop(lightToolbar, lightToolbar.rect(), 2.0, PreprocessMode::Contrast);
    const OcrScanResult resLight = NativeOcrEngine::instance().recognizePdfCrop(contrast, 85);
    QVERIFY2(resLight.pageInfo.valid(), qPrintable("Native OCR failed on light toolbar: " + resLight.rawText));
    QCOMPARE(resLight.pageInfo.pageNumber, 27);
#endif
  }
};

QTEST_MAIN(TestOcrParser)
#include "TestOcrParser.moc"
