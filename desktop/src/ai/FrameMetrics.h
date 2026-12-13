#pragma once

#include <QImage>
#include <QRect>
#include <QSize>
#include <QVector>

namespace deepstudy {

enum class PreprocessMode {
  Raw,
  Contrast,
  InvertContrast,
  Binary,
};

QVector<double> compute32x32Grid(const QImage& img);
double calculateGridDifference(const QVector<double>& gridA, const QVector<double>& gridB);
double regionAverageLuminance(const QImage& img, const QRect& rect);
QImage downscaleToMaxDim(const QImage& img, int maxDim = 1024);
QImage preprocessCrop(const QImage& source, const QRect& rect, double upscale, PreprocessMode mode);

} // namespace deepstudy
