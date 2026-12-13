#pragma once

#include <QLabel>
#include <QPdfDocument>
#include <QPdfView>
#include <QPlainTextEdit>
#include <QPushButton>
#include <QSpinBox>
#include <QWidget>

namespace deepstudy {

class DataStore;
class StudyTimer;

class PdfWorkspaceView : public QWidget {
  Q_OBJECT

public:
  PdfWorkspaceView(DataStore* store, StudyTimer* timer, QWidget* parent = nullptr);

  void refresh();

signals:
  void statusNotification(const QString& msg, const QString& level);

private slots:
  void openPdfFile();
  void onPrevPage();
  void onNextPage();
  void onPageSpinChanged(int oneBasedPage);
  void saveCheckpoint();

private:
  void loadPdfPath(const QString& path);

  DataStore* m_store = nullptr;
  StudyTimer* m_timer = nullptr;
  QPdfDocument* m_doc = nullptr;
  QPdfView* m_pdfView = nullptr;

  QString m_loadedFilePath;
  bool m_syncingPage = false;

  QLabel* m_courseLbl = nullptr;
  QLabel* m_docFileLbl = nullptr;
  QLabel* m_pageTotalLbl = nullptr;
  QLabel* m_checkpointLbl = nullptr;
  QLabel* m_timerLbl = nullptr;
  QPushButton* m_timerToggleBtn = nullptr;
  QSpinBox* m_pageSpin = nullptr;
  QPlainTextEdit* m_notesEdit = nullptr;
};

} // namespace deepstudy
