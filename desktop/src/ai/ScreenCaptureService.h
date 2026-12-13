#pragma once

#include <QImage>
#include <QStringList>

namespace deepstudy {

class ScreenCaptureService {
public:
  static QStringList availableScreenNames();
  static QImage captureScreen(int screenIndex = 0);
};

} // namespace deepstudy
