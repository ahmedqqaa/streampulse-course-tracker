#pragma once

#include "ai/YouTubeFetcher.h"
#include "core/Models.h"
#include <QCheckBox>
#include <QDialog>
#include <QLabel>
#include <QLineEdit>
#include <QPlainTextEdit>
#include <QTabWidget>

namespace deepstudy {

class OutlineImportDialog : public QDialog {
  Q_OBJECT

public:
  explicit OutlineImportDialog(const Course& course, const QString& serverUrl, QWidget* parent = nullptr);

  QList<StudyTask> importedTasks() const { return m_resultTasks; }
  QString fetchedTitle() const { return m_fetchedDetails.title; }
  qint64 fetchedDurationSec() const { return m_applyMetaChk && m_applyMetaChk->isChecked() ? m_fetchedDetails.durationSeconds : 0; }
  bool applyMetadata() const { return m_applyMetaChk && m_applyMetaChk->isChecked() && !m_fetchedDetails.videoId.isEmpty(); }

private:
  CourseType m_courseType;
  YouTubeFetcher* m_fetcher = nullptr;
  YouTubeDetails m_fetchedDetails;
  QList<StudyTask> m_resultTasks;

  QTabWidget* m_tabs = nullptr;
  QLineEdit* m_urlEdit = nullptr;
  QLabel* m_fetchStatusLbl = nullptr;
  QCheckBox* m_applyMetaChk = nullptr;
  QPlainTextEdit* m_rawOutlineEdit = nullptr;
  QLabel* m_previewCountLbl = nullptr;
};

} // namespace deepstudy
