#pragma once

#include <QString>
#include <QStringList>

namespace deepstudy {

struct PdfPageParseResult {
  int pageNumber = 0;
  int totalPages = 0;
  QString confidence; // "high" | "medium" | empty
  bool valid() const { return pageNumber >= 1; }
};

PdfPageParseResult extractPdfPageInfo(const QString& rawText, int expectedTotal = 0);
QStringList extractTimestamps(const QString& rawText);
bool isSpreadsheetText(const QString& rawText);
QString selectBestCurrentTimestamp(const QStringList& timestamps);

} // namespace deepstudy
