#include "ai/YouTubeFetcher.h"

#include "core/FormatUtils.h"
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QUrlQuery>

namespace deepstudy {

YouTubeFetcher::YouTubeFetcher(QObject* parent) : QObject(parent) {}

static QString extractVideoId(const QString& input) {
  const QUrl u(input.trimmed());
  if (u.isValid() && !u.host().isEmpty()) {
    if (u.host().contains("youtu.be")) return u.path().mid(1).section('/', 0, 0);
    const QUrlQuery q(u);
    if (q.hasQueryItem("v")) return q.queryItemValue("v");
    if (u.path().contains("/embed/")) return u.path().section("/embed/", 1, 1).section('/', 0, 0);
  }
  QRegularExpression idRe(R"(^[a-zA-Z0-9_-]{11}$)");
  return idRe.match(input.trimmed()).hasMatch() ? input.trimmed() : QString();
}

void YouTubeFetcher::fetch(const QString& videoUrl, const QString& fallbackServerUrl) {
  const QString videoId = extractVideoId(videoUrl);
  if (videoId.isEmpty()) {
    emit fetched({}, "Invalid YouTube URL or 11-character Video ID.");
    return;
  }

  QNetworkRequest req(QUrl(QString("https://www.youtube.com/watch?v=%1").arg(videoId)));
  req.setRawHeader("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36");
  req.setRawHeader("Accept-Language", "en-US,en;q=0.9");
  req.setTransferTimeout(12000);

  QNetworkReply* reply = m_net.get(req);
  connect(reply, &QNetworkReply::finished, this, [this, reply, videoId, videoUrl, fallbackServerUrl]() {
    reply->deleteLater();
    const QString html = QString::fromUtf8(reply->readAll());
    QRegularExpression playerRe(R"(ytInitialPlayerResponse\s*=\s*(\{.+?\});(?:var|\s*</script>))",
                                QRegularExpression::DotMatchesEverythingOption);
    auto m = playerRe.match(html);
    if (reply->error() == QNetworkReply::NoError && m.hasMatch()) {
      const QJsonObject pr = QJsonDocument::fromJson(m.captured(1).toUtf8()).object();
      const QJsonObject detailsObj = pr.value("videoDetails").toObject();
      YouTubeDetails d;
      d.videoId = videoId;
      d.title = detailsObj.value("title").toString("YouTube Course");
      d.durationSeconds = detailsObj.value("lengthSeconds").toString().toLongLong();
      d.durationFormatted = formatSeconds(d.durationSeconds);
      d.chapters = parseYouTubeChapters(detailsObj.value("shortDescription").toString());
      emit fetched(d, QString());
      return;
    }

    if (!fallbackServerUrl.isEmpty()) {
      QUrl url(fallbackServerUrl + "/api/fetch-youtube");
      url.setQuery(QUrlQuery{{"url", videoUrl}});
      QNetworkRequest sReq(url);
      sReq.setTransferTimeout(12000);
      QNetworkReply* sRep = m_net.get(sReq);
      connect(sRep, &QNetworkReply::finished, this, [this, sRep]() {
        sRep->deleteLater();
        const QJsonObject o = QJsonDocument::fromJson(sRep->readAll()).object();
        if (sRep->error() != QNetworkReply::NoError || !o.value("success").toBool()) {
          emit fetched({}, o.value("error").toString(sRep->errorString()));
          return;
        }
        YouTubeDetails d;
        d.videoId = o.value("videoId").toString();
        d.title = o.value("title").toString();
        d.durationSeconds = o.value("durationSeconds").toInteger(0);
        d.durationFormatted = o.value("durationFormatted").toString(formatSeconds(d.durationSeconds));
        for (const auto& v : o.value("chapters").toArray()) d.chapters.append(StudyTask::fromJson(v.toObject()));
        emit fetched(d, QString());
      });
      return;
    }

    emit fetched({}, "Could not extract YouTube metadata.");
  });
}

} // namespace deepstudy
