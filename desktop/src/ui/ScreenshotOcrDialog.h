#pragma once

#include "core/Models.h"
#include <QComboBox>
#include <QDialog>
#include <QImage>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QRectF>
#include <QSpinBox>

namespace deepstudy {

class OllamaClient;
class CropCanvasWidget;

class ScreenshotOcrDialog : public QDialog {
  Q_OBJECT

public:
  ScreenshotOcrDialog(const QList<Course>& courses, const QString& activeCourseId,
                      OllamaClient* ollama, QWidget* parent = nullptr);

  QString selectedCourseId() const;
  bool isPdfResult() const { return m_isPdf; }
  int detectedPage() const { return m_pageSpin->value(); }
  qint64 detectedSeconds() const { return m_detectedSec; }
  int studyMinutes() const { return m_minutesSpin->value(); }
  QString note() const { return m_noteEdit->text().trimmed(); }

protected:
  void keyPressEvent(QKeyEvent* event) override;

private slots:
  void loadFromFile();
  void pasteFromClipboard();
  void capturePrimaryScreen();
  void presetTopToolbar();
  void presetBottomPlayer();
  void presetFullImage();
  void runNativeOcr();

private:
  void setSourceImage(const QImage& img, const QString& label);
  const Course* currentCourse() const;
  void updateModeFields();

  QList<Course> m_courses;
  OllamaClient* m_ollama = nullptr;
  QImage m_sourceImage;
  bool m_isPdf = false;
  qint64 m_detectedSec = 0;

  QComboBox* m_courseCombo = nullptr;
  CropCanvasWidget* m_canvas = nullptr;
  QLabel* m_statusLbl = nullptr;
  QLabel* m_rawTextLbl = nullptr;

  QSpinBox* m_pageSpin = nullptr;
  QLineEdit* m_timestampEdit = nullptr;
  QSpinBox* m_minutesSpin = nullptr;
  QLineEdit* m_noteEdit = nullptr;
  QPushButton* m_scanBtn = nullptr;
  QPushButton* m_applyBtn = nullptr;
};

} // namespace deepstudy
