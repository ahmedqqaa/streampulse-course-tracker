#include "core/AppVersion.h"
#include "ui/MainWindow.h"
#include "ui/Theme.h"
#include <QApplication>
#include <QIcon>

int main(int argc, char* argv[]) {
  QApplication app(argc, argv);
  QApplication::setApplicationName(deepstudy::kAppName);
  QApplication::setOrganizationName(deepstudy::kOrgName);
  QApplication::setApplicationVersion(deepstudy::kAppVersion);

  app.setStyleSheet(deepstudy::deepStudyStyleSheet());
  app.setWindowIcon(QIcon(":/icons/deepstudy.svg"));

  deepstudy::MainWindow window;
  window.show();
  return app.exec();
}
