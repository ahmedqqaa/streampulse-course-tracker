#pragma once

#include <QDialog>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QTabWidget>

namespace deepstudy {

class DataStore;

class AuthDialog : public QDialog {
  Q_OBJECT

public:
  explicit AuthDialog(DataStore* store, QWidget* parent = nullptr);

private:
  void refreshSignedInBanner();

  DataStore* m_store = nullptr;
  QLabel* m_accountBanner = nullptr;
  QLabel* m_feedbackLbl = nullptr;
  QTabWidget* m_tabs = nullptr;
  QLineEdit* m_loginUser = nullptr;
  QLineEdit* m_loginPass = nullptr;
  QLineEdit* m_regDisplay = nullptr;
  QLineEdit* m_regUser = nullptr;
  QLineEdit* m_regPass = nullptr;
  QPushButton* m_syncNowBtn = nullptr;
  QPushButton* m_pushBtn = nullptr;
  QPushButton* m_logoutBtn = nullptr;
};

} // namespace deepstudy
