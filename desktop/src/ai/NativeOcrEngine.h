#pragma once

#include "ai/OcrParser.h"
#include <QImage>
#include <QMutex>
#include <QObject>

namespace deepstudy {

struct OcrScanResult {
  bool success = false;
  QString rawText;
  QString currentTimestamp;
  QString totalDuration;
  bool isSpreadsheet = false;
  PdfPageParseResult pageInfo;
};

class NativeOcrEngine {
public:
  static NativeOcrEngine& instance();

  QString recognizeText(const QImage& preprocessedImg, const QString& whitelist, int psmMode);
  OcrScanResult recognizePdfCrop(const QImage& preprocessedImg, int expectedTotalPages);
  OcrScanResult recognizeVideoCrop(const QImage& preprocessedImg);

private:
  NativeOcrEngine() = default;
  QString resolveTessdataPath() const;
  QString recognizeViaCli(const QImage& img, const QString& whitelist, int psmMode) const;

  QMutex m_mutex;
};

} // namespace deepstudy
