#pragma once

#include "core/Models.h"
#include <QImage>
#include <QList>
#include <QString>

namespace deepstudy {

struct GeneratedMeme {
  QString id;
  QString timestamp;
  QString topText;
  QString bottomText;
  QString source;
  QString reason;
  QImage image;
};

class MemeGenerator {
public:
  static QList<MemeClip> discoverBuiltInClips();
  static QPair<QString, QString> pickRoastCaptions(const Course* activeCourse, const QString& topic,
                                                   const QString& subject, const QString& customTop = {},
                                                   const QString& customBottom = {});
  static QImage renderMemeImage(const QString& topText, const QString& bottomText, const QString& reasonText = {});
};

} // namespace deepstudy
