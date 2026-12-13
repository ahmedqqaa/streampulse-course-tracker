#pragma once

#include "core/Models.h"
#include <QNetworkAccessManager>
#include <QObject>

namespace deepstudy {

struct YouTubeDetails {
  QString videoId;
  QString title;
  qint64 durationSeconds = 0;
  QString durationFormatted;
  QList<StudyTask> chapters;
};

class YouTubeFetcher : public QObject {
  Q_OBJECT

public:
  explicit YouTubeFetcher(QObject* parent = nullptr);

  void fetch(const QString& videoUrl, const QString& fallbackServerUrl = "http://localhost:3000");

signals:
  void fetched(const YouTubeDetails& details, const QString& errorMsg);

private:
  QNetworkAccessManager m_net;
};

} // namespace deepstudy
