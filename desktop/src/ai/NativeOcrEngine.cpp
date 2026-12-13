#include "ai/NativeOcrEngine.h"

#include <QCoreApplication>
#include <QDir>
#include <QFileInfo>
#include <QProcess>
#include <QTemporaryFile>
#include <algorithm>
#include <clocale>

#if DEEPSTUDY_HAS_TESSERACT
#include <leptonica/allheaders.h>
#include <tesseract/baseapi.h>
#endif

namespace deepstudy {

NativeOcrEngine& NativeOcrEngine::instance() {
  static NativeOcrEngine eng;
  return eng;
}

QString NativeOcrEngine::resolveTessdataPath() const {
  QStringList candidates = {
      "/usr/share/tessdata",
      "/usr/share/tesseract-ocr/5/tessdata",
      "/usr/share/tesseract-ocr/4.00/tessdata",
      "C:/Program Files/Tesseract-OCR/tessdata",
  };
  if (QCoreApplication::instance()) {
    candidates.prepend(QCoreApplication::applicationDirPath());
    candidates.prepend(QCoreApplication::applicationDirPath() + "/tessdata");
  }
#ifdef DEEPSTUDY_REPO_ROOT
  candidates.prepend(QString(DEEPSTUDY_REPO_ROOT));
#endif
  for (const QString& dir : candidates) {
    if (QFileInfo::exists(QDir(dir).filePath("eng.traineddata"))) {
      return dir;
    }
  }
  return {};
}

QString NativeOcrEngine::recognizeText(const QImage& preprocessedImg, const QString& whitelist, int psmMode) {
  if (preprocessedImg.isNull()) return {};

#if DEEPSTUDY_HAS_TESSERACT
  QMutexLocker locker(&m_mutex);
  const QImage rgb = preprocessedImg.convertToFormat(QImage::Format_RGB888);

  std::setlocale(LC_NUMERIC, "C");
  tesseract::TessBaseAPI api;
  const QByteArray tessDirUtf8 = resolveTessdataPath().toUtf8();
  const char* dataArg = tessDirUtf8.isEmpty() ? nullptr : tessDirUtf8.constData();
  if (api.Init(dataArg, "eng") == 0) {
    api.SetPageSegMode(static_cast<tesseract::PageSegMode>(psmMode));
    if (!whitelist.isEmpty()) {
      api.SetVariable("tessedit_char_whitelist", whitelist.toUtf8().constData());
    }
    api.SetImage(rgb.constBits(), rgb.width(), rgb.height(), 3, rgb.bytesPerLine());
    char* out = api.GetUTF8Text();
    QString text = out ? QString::fromUtf8(out) : QString();
    delete[] out;
    api.End();
    return text.trimmed();
  }
#endif

  return recognizeViaCli(preprocessedImg, whitelist, psmMode);
}

QString NativeOcrEngine::recognizeViaCli(const QImage& img, const QString& whitelist, int psmMode) const {
  QTemporaryFile tmp(QDir::tempPath() + "/deepstudy_ocr_XXXXXX.png");
  if (!tmp.open()) return {};
  tmp.close();
  if (!img.save(tmp.fileName(), "PNG")) return {};

  QString exe = "tesseract";
#ifdef Q_OS_WIN
  if (QFileInfo::exists("C:/Program Files/Tesseract-OCR/tesseract.exe")) {
    exe = "C:/Program Files/Tesseract-OCR/tesseract.exe";
  }
#endif

  QStringList args{tmp.fileName(), "stdout", "--psm", QString::number(psmMode), "-l", "eng"};
  if (!whitelist.isEmpty()) {
    args << "-c" << QString("tessedit_char_whitelist=%1").arg(whitelist);
  }
  const QString tessDir = resolveTessdataPath();
  if (!tessDir.isEmpty()) {
    args << "--tessdata-dir" << tessDir;
  }

  QProcess proc;
  proc.start(exe, args);
  if (!proc.waitForFinished(4000)) {
    proc.kill();
    return {};
  }
  return QString::fromUtf8(proc.readAllStandardOutput()).trimmed();
}

OcrScanResult NativeOcrEngine::recognizePdfCrop(const QImage& preprocessedImg, int expectedTotalPages) {
  OcrScanResult out;
  const QString whitelist = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789:/.-[]() ";
  for (int psm : {6, 7, 11}) {
    const QString text = recognizeText(preprocessedImg, whitelist, psm);
    const PdfPageParseResult parsed = extractPdfPageInfo(text, expectedTotalPages);
    out.rawText = text;
    if (parsed.valid()) {
      out.success = true;
      out.pageInfo = parsed;
      return out;
    }
  }
  // Fallback without whitelist (guards older Tesseract 4.x LSTM whitelist quirks)
  for (int psm : {6, 7}) {
    const QString text = recognizeText(preprocessedImg, {}, psm);
    const PdfPageParseResult parsed = extractPdfPageInfo(text, expectedTotalPages);
    if (out.rawText.isEmpty()) out.rawText = text;
    if (parsed.valid()) {
      out.success = true;
      out.rawText = text;
      out.pageInfo = parsed;
      return out;
    }
  }
  out.success = true;
  return out;
}

OcrScanResult NativeOcrEngine::recognizeVideoCrop(const QImage& preprocessedImg) {
  OcrScanResult out;
  const QString whitelist = "0123456789:.-/ ";
  for (int psm : {6, 11, 7}) {
    const QString text = recognizeText(preprocessedImg, whitelist, psm);
    out.rawText = text;
    if (isSpreadsheetText(text)) {
      out.success = true;
      out.isSpreadsheet = true;
      return out;
    }
    QStringList ts = extractTimestamps(text);
    const QString best = selectBestCurrentTimestamp(ts);
    if (!best.isEmpty()) {
      out.success = true;
      out.currentTimestamp = best;
      if (ts.size() >= 2) out.totalDuration = ts.last();
      return out;
    }
  }
  out.success = true;
  return out;
}

} // namespace deepstudy
