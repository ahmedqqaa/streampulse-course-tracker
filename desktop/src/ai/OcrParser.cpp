#include "ai/OcrParser.h"

#include "core/FormatUtils.h"
#include <QRegularExpression>
#include <algorithm>
#include <cmath>

namespace deepstudy {

PdfPageParseResult extractPdfPageInfo(const QString& rawText, int expectedTotal) {
  if (rawText.trimmed().isEmpty()) return {};

  QString cleaned = rawText;
  cleaned.replace('|', '/');
  cleaned.replace(QRegularExpression(R"([oO](?=\d)|(?<=\d)[oO])"), "0");
  cleaned.replace(QRegularExpression(R"([lI](?=\d)|(?<=\d)[lI])"), "1");

  // Strict match only: X / expectedTotal or Page X of expectedTotal (reject percentages, dates, decimals)
  QRegularExpression re(R"((?:^|[^\d.])(\d{1,4})\s*(?:/|\bof\b)\s*(\d{1,4})(?!\s*%))", QRegularExpression::CaseInsensitiveOption);
  auto it = re.globalMatch(cleaned);
  while (it.hasNext()) {
    const auto m = it.next();
    const int p = m.captured(1).toInt();
    const int tot = m.captured(2).toInt();
    if (p < 1 || tot < 2 || p > tot) continue;
    if (expectedTotal > 0) {
      if (tot == expectedTotal) {
        return {p, tot, "high"};
      }
      if (std::abs(tot - expectedTotal) <= 3 &&
          QString::number(tot).length() == QString::number(expectedTotal).length()) {
        return {p, tot, "medium"};
      }
    } else if (tot >= 5 && tot <= 5000) {
      return {p, tot, "medium"};
    }
  }
  return {};
}

QStringList extractTimestamps(const QString& rawText) {
  if (rawText.trimmed().isEmpty()) return {};

  QString cleaned = rawText;
  cleaned.replace(QRegularExpression(R"([oO](?=\d)|(?<=\d)[oO])"), "0");
  cleaned.replace(QRegularExpression(R"([lI|](?=\d)|(?<=\d)[lI|])"), "1");
  cleaned.replace(QRegularExpression(R"((\d{1,2})\s*[:;.,'"]\s*(\d{2})\s*[:;.,'"]\s*(\d{2}))"), R"(\1:\2:\3)");
  cleaned.replace(QRegularExpression(R"((\d{1,2})\s*[:;.,'"]\s*(\d{2}))"), R"(\1:\2)");
  cleaned.replace(QRegularExpression(R"((\d{1,2})\s+(\d{2})\s+(\d{2}))"), R"(\1:\2:\3)");
  cleaned.replace(QRegularExpression(R"((\d{1,2})\s+(\d{2}))"), R"(\1:\2)");

  QRegularExpression re(R"((-)?\b(\d{1,2}:\d{2}(?::\d{2})?)\b)");
  QStringList valid;
  auto it = re.globalMatch(cleaned);
  while (it.hasNext()) {
    const auto m = it.next();
    if (!m.captured(1).isEmpty()) continue;
    const QStringList parts = m.captured(2).split(':');
    if (parts.size() == 3 && parts[1].toInt() < 60 && parts[2].toInt() < 60) {
      valid.append(m.captured(2));
    } else if (parts.size() == 2 && parts[1].toInt() < 60) {
      valid.append(m.captured(2));
    }
  }
  return valid;
}

bool isSpreadsheetText(const QString& rawText) {
  if (rawText.trimmed().isEmpty()) return false;
  if (extractTimestamps(rawText).size() >= 3) return true;

  const QStringList lines = rawText.split('\n', Qt::SkipEmptyParts);
  int multiColRows = 0;
  for (const QString& line : lines) {
    if (line.trimmed().split(QRegularExpression(R"(\s+)"), Qt::SkipEmptyParts).size() >= 3) {
      multiColRows++;
    }
  }
  return lines.size() >= 3 && multiColRows >= 2;
}

QString selectBestCurrentTimestamp(const QStringList& timestamps) {
  if (timestamps.isEmpty() || timestamps.size() >= 3) return {};
  if (timestamps.size() == 1) return timestamps.first();
  QStringList sorted = timestamps;
  std::sort(sorted.begin(), sorted.end(), [](const QString& a, const QString& b) {
    return parseTimestamp(a) < parseTimestamp(b);
  });
  return sorted.first();
}

} // namespace deepstudy
