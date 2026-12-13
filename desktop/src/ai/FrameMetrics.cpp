#include "ai/FrameMetrics.h"

#include <QPainter>
#include <QtGlobal>
#include <algorithm>
#include <cmath>

namespace deepstudy {

QVector<double> compute32x32Grid(const QImage& img) {
  if (img.isNull()) return {};
  const QImage scaled = img.scaled(32, 32, Qt::IgnoreAspectRatio, Qt::SmoothTransformation)
                            .convertToFormat(QImage::Format_RGB888);
  QVector<double> grid;
  grid.reserve(1024);
  for (int y = 0; y < 32; ++y) {
    const uchar* row = scaled.constScanLine(y);
    for (int x = 0; x < 32; ++x) {
      const int idx = x * 3;
      const double lum = 0.299 * row[idx] + 0.587 * row[idx + 1] + 0.114 * row[idx + 2];
      grid.append(lum);
    }
  }
  return grid;
}

double calculateGridDifference(const QVector<double>& gridA, const QVector<double>& gridB) {
  if (gridA.isEmpty() || gridA.size() != gridB.size()) return 1.0;
  double sumDiff = 0.0;
  for (int i = 0; i < gridA.size(); ++i) {
    sumDiff += std::abs(gridA[i] - gridB[i]);
  }
  return sumDiff / (static_cast<double>(gridA.size()) * 255.0);
}

double regionAverageLuminance(const QImage& img, const QRect& rect) {
  if (img.isNull()) return 128.0;
  const QRect clipped = rect.intersected(img.rect());
  if (!clipped.isValid() || clipped.width() < 2 || clipped.height() < 2) return 128.0;

  const QImage sample = img.copy(clipped)
                             .scaled(100, 40, Qt::IgnoreAspectRatio, Qt::FastTransformation)
                             .convertToFormat(QImage::Format_RGB888);
  double totalLum = 0.0;
  const int count = sample.width() * sample.height();
  for (int y = 0; y < sample.height(); ++y) {
    const uchar* row = sample.constScanLine(y);
    for (int x = 0; x < sample.width(); ++x) {
      const int idx = x * 3;
      totalLum += 0.299 * row[idx] + 0.587 * row[idx + 1] + 0.114 * row[idx + 2];
    }
  }
  return totalLum / qMax(1, count);
}

QImage downscaleToMaxDim(const QImage& img, int maxDim) {
  if (img.isNull()) return {};
  if (img.width() <= maxDim && img.height() <= maxDim) return img;
  return img.scaled(maxDim, maxDim, Qt::KeepAspectRatio, Qt::SmoothTransformation);
}

QImage preprocessCrop(const QImage& source, const QRect& rect, double upscale, PreprocessMode mode) {
  if (source.isNull()) return {};
  const QRect clipped = rect.intersected(source.rect());
  if (!clipped.isValid() || clipped.width() < 4 || clipped.height() < 4) return {};

  const QImage cropped = source.copy(clipped);
  const int dstW = qMax(8, static_cast<int>(std::llround(cropped.width() * upscale)));
  const int dstH = qMax(8, static_cast<int>(std::llround(cropped.height() * upscale)));
  QImage scaled = cropped.scaled(dstW, dstH, Qt::IgnoreAspectRatio, Qt::SmoothTransformation)
                      .convertToFormat(QImage::Format_RGB888);

  if (mode == PreprocessMode::Raw) return scaled;

  if (mode == PreprocessMode::Contrast || mode == PreprocessMode::InvertContrast) {
    const bool invert = (mode == PreprocessMode::InvertContrast);
    int minLum = 255;
    int maxLum = 0;
    for (int y = 0; y < scaled.height(); ++y) {
      const uchar* row = scaled.constScanLine(y);
      for (int x = 0; x < scaled.width(); ++x) {
        const int idx = x * 3;
        const int lum = static_cast<int>(0.299 * row[idx] + 0.587 * row[idx + 1] + 0.114 * row[idx + 2]);
        minLum = qMin(minLum, lum);
        maxLum = qMax(maxLum, lum);
      }
    }
    const double range = qMax(1, maxLum - minLum);
    for (int y = 0; y < scaled.height(); ++y) {
      uchar* row = scaled.scanLine(y);
      for (int x = 0; x < scaled.width(); ++x) {
        const int idx = x * 3;
        const double lum = 0.299 * row[idx] + 0.587 * row[idx + 1] + 0.114 * row[idx + 2];
        int stretched = qBound(0, static_cast<int>(std::llround(((lum - minLum) / range) * 255.0)), 255);
        if (invert) stretched = 255 - stretched;
        row[idx] = row[idx + 1] = row[idx + 2] = static_cast<uchar>(stretched);
      }
    }
  } else {
    double totalLum = 0.0;
    double borderLum = 0.0;
    int borderCount = 0;
    const int w = scaled.width();
    const int h = scaled.height();
    for (int y = 0; y < h; ++y) {
      const uchar* row = scaled.constScanLine(y);
      for (int x = 0; x < w; ++x) {
        const int idx = x * 3;
        const double lum = 0.299 * row[idx] + 0.587 * row[idx + 1] + 0.114 * row[idx + 2];
        totalLum += lum;
        if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
          borderLum += lum;
          borderCount++;
        }
      }
    }
    const double bgLum = borderCount > 0 ? borderLum / borderCount : (totalLum / qMax(1, w * h));
    const bool isDark = bgLum <= 135.0;
    const double threshold = isDark ? qBound(65.0, bgLum + 30.0, 220.0) : qBound(65.0, bgLum - 35.0, 210.0);

    for (int y = 0; y < h; ++y) {
      uchar* row = scaled.scanLine(y);
      for (int x = 0; x < w; ++x) {
        const int idx = x * 3;
        const double lum = 0.299 * row[idx] + 0.587 * row[idx + 1] + 0.114 * row[idx + 2];
        const bool isText = isDark ? (lum > threshold) : (lum < threshold);
        const uchar val = isText ? 0 : 255;
        row[idx] = row[idx + 1] = row[idx + 2] = val;
      }
    }
  }

  constexpr int kPad = 16;
  QImage padded(scaled.width() + kPad * 2, scaled.height() + kPad * 2, QImage::Format_RGB888);
  padded.fill(Qt::white);
  QPainter p(&padded);
  p.drawImage(kPad, kPad, scaled);
  return padded;
}

} // namespace deepstudy
