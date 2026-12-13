#include "media/MemeGenerator.h"

#include "core/FormatUtils.h"
#include <QCoreApplication>
#include <QDir>
#include <QFont>
#include <QFontMetrics>
#include <QLinearGradient>
#include <QPainter>
#include <QPainterPath>
#include <QRadialGradient>
#include <QRandomGenerator>

namespace deepstudy {

QList<MemeClip> MemeGenerator::discoverBuiltInClips() {
  QList<MemeClip> out;
  QStringList dirs = {
      QCoreApplication::applicationDirPath() + "/memefocus/sample-brainrot-clips",
      QCoreApplication::applicationDirPath() + "/assets/memes",
      QDir::current().filePath("memefocus/sample-brainrot-clips"),
      QDir::current().filePath("assets/memes"),
  };
#ifdef DEEPSTUDY_REPO_ROOT
  dirs.prepend(QDir(QString(DEEPSTUDY_REPO_ROOT)).filePath("memefocus/sample-brainrot-clips"));
  dirs.prepend(QDir(QString(DEEPSTUDY_REPO_ROOT)).filePath("assets/memes"));
#endif

  static const QStringList kVideoExt = {"mp4", "webm", "mov"};
  static const QStringList kAudioExt = {"mp3", "wav"};
  static const QStringList kImageExt = {"gif", "png", "jpg", "jpeg", "webp"};

  QSet<QString> seenNames;
  for (const QString& dPath : dirs) {
    QDir d(dPath);
    if (!d.exists()) continue;
    for (const QFileInfo& fi : d.entryInfoList(QDir::Files | QDir::Readable)) {
      const QString ext = fi.suffix().toLower();
      QString kind;
      if (kVideoExt.contains(ext)) kind = "video";
      else if (kAudioExt.contains(ext)) kind = "audio";
      else if (kImageExt.contains(ext)) kind = "image";
      else continue;

      if (seenNames.contains(fi.fileName())) continue;
      seenNames.insert(fi.fileName());

      QString cleanName = fi.completeBaseName();
      cleanName.replace('-', ' ').replace('_', ' ');
      QString id = "builtin_" + fi.fileName();
      id.replace('.', '_').replace('-', '_');
      out.append({id, cleanName, fi.fileName(), fi.absoluteFilePath(), kind, false});
    }
  }
  return out;
}

QPair<QString, QString> MemeGenerator::pickRoastCaptions(const Course* activeCourse, const QString& topic,
                                                         const QString& subject, const QString& customTop,
                                                         const QString& customBottom) {
  if (!customTop.isEmpty() || !customBottom.isEmpty()) {
    return {(customTop.isEmpty() ? "WHEN YOU ARE NOT STUDYING" : customTop).toUpper(),
            (customBottom.isEmpty() ? "LOCK IN RIGHT NOW" : customBottom).toUpper()};
  }

  const QString courseLabel = (subject.isEmpty() ? (activeCourse ? activeCourse->title : "YOUR STUDY") : subject).left(32).toUpper();
  if (!topic.isEmpty() && topic != "Active Session" && topic != "Ready" && topic != "Unverified") {
    const int pct = activeCourse ? computeCourseMeta(*activeCourse).percent : 0;
    return {QString("CAUGHT DOING \"%1\"").arg(topic.left(34).toUpper()),
            QString("%1 IS WAITING AT %2%").arg(courseLabel).arg(pct)};
  }

  if (activeCourse && activeCourse->type == CourseType::Pdf) {
    const int left = qMax(0, activeCourse->totalPages - activeCourse->currentPage);
    return {QString("%1 PAGES LEFT IN PDF").arg(left), "AND YOU STOPPED STUDYING?! LOCK IN!"};
  }

  static const QList<QPair<QString, QString>> kTemplates = {
      {"ME: JUST 1 MINUTE BREAK", "STUDY TRACKER: BRO IT HAS BEEN 20 MINUTES"},
      {"THE COURSE PROGRESS BAR", "WATCHING YOU OPEN ANOTHER WINDOW"},
      {"POV: YOU PROMISED TO LOCK IN", "BUT CHOSE SCROLLING OVER KNOWLEDGE"},
      {"YOUR BRAIN CELLS RIGHT NOW:", "\"PLEASE JUST READ ONE MORE PAGE\""},
      {"LOCK IN SOLDIER", "THAT PDF / EXAM IS NOT FINISHING ITSELF"},
  };
  return kTemplates.at(QRandomGenerator::global()->bounded(kTemplates.size()));
}

QImage MemeGenerator::renderMemeImage(const QString& topText, const QString& bottomText, const QString& reasonText) {
  QImage canvas(640, 420, QImage::Format_ARGB32);
  QPainter p(&canvas);
  p.setRenderHint(QPainter::Antialiasing);
  p.setRenderHint(QPainter::TextAntialiasing);

  QLinearGradient bg(0, 0, 640, 420);
  bg.setColorAt(0.0, QColor("#1e1b4b"));
  bg.setColorAt(0.5, QColor("#4c0519"));
  bg.setColorAt(1.0, QColor("#090d16"));
  p.fillRect(canvas.rect(), bg);

  QRadialGradient glow(320, 210, 260);
  glow.setColorAt(0.0, QColor(244, 63, 94, 95));
  glow.setColorAt(1.0, QColor(0, 0, 0, 0));
  p.fillRect(canvas.rect(), glow);

  p.setFont(QFont("Sans Serif", 54));
  p.setPen(Qt::white);
  p.drawText(QRect(0, 118, 640, 100), Qt::AlignCenter, "LOCK IN");

  if (!reasonText.isEmpty()) {
    p.setFont(QFont("Monospace", 11, QFont::Bold));
    p.setPen(QColor("#fda4af"));
    p.drawText(QRect(24, 240, 592, 48), Qt::AlignCenter | Qt::TextWordWrap, reasonText.left(68).toUpper());
  }

  auto drawOutlined = [&](const QString& txt, const QRect& box, int flags) {
    QFont f("Impact", 24, QFont::Black);
    p.setFont(f);
    p.setPen(Qt::black);
    for (int dx : {-3, 0, 3}) {
      for (int dy : {-3, 0, 3}) {
        if (dx == 0 && dy == 0) continue;
        p.drawText(box.translated(dx, dy), flags | Qt::TextWordWrap, txt);
      }
    }
    p.setPen(Qt::white);
    p.drawText(box, flags | Qt::TextWordWrap, txt);
  };

  drawOutlined(topText, QRect(24, 14, 592, 105), Qt::AlignHCenter | Qt::AlignTop);
  drawOutlined(bottomText, QRect(24, 295, 592, 110), Qt::AlignHCenter | Qt::AlignBottom);
  return canvas;
}

} // namespace deepstudy
