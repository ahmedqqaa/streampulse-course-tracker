#include "ai/ScreenCaptureService.h"

#include <QGuiApplication>
#include <QPixmap>
#include <QScreen>

namespace deepstudy {

QStringList ScreenCaptureService::availableScreenNames() {
  QStringList names;
  const auto screens = QGuiApplication::screens();
  for (int i = 0; i < screens.size(); ++i) {
    QScreen* s = screens.at(i);
    const QRect g = s->geometry();
    names.append(QString("Screen %1: %2 (%3x%4)")
                     .arg(i + 1)
                     .arg(s->name())
                     .arg(g.width())
                     .arg(g.height()));
  }
  if (names.isEmpty()) names.append("Primary Display");
  return names;
}

QImage ScreenCaptureService::captureScreen(int screenIndex) {
  const auto screens = QGuiApplication::screens();
  if (screens.isEmpty()) return {};
  QScreen* screen = (screenIndex >= 0 && screenIndex < screens.size())
      ? screens.at(screenIndex)
      : QGuiApplication::primaryScreen();
  if (!screen) return {};
  const QPixmap pix = screen->grabWindow(0);
  return pix.toImage();
}

} // namespace deepstudy
