#include "ui/AuthDialog.h"
#include "core/DataStore.h"
#include <QFormLayout>
#include <QHBoxLayout>
#include <QVBoxLayout>

namespace deepstudy {

AuthDialog::AuthDialog(DataStore* store, QWidget* parent)
  : QDialog(parent), m_store(store) {
  setWindowTitle("DeepStudy — Account & Server Sync");
  setMinimumWidth(430);

  auto* root = new QVBoxLayout(this);
  root->setSpacing(10);

  auto* heading = new QLabel("Cloud Sync Account (Compatible with DeepStudy Web Server)");
  heading->setProperty("heading", true);
  heading->setWordWrap(true);
  root->addWidget(heading);

  m_accountBanner = new QLabel;
  m_accountBanner->setWordWrap(true);
  root->addWidget(m_accountBanner);

  auto* syncRow = new QHBoxLayout;
  m_syncNowBtn = new QPushButton("Pull from Server");
  m_syncNowBtn->setProperty("accent", "cyan");
  m_pushBtn = new QPushButton("Push Local State");
  m_logoutBtn = new QPushButton("Sign Out");
  m_logoutBtn->setProperty("accent", "rose");

  connect(m_syncNowBtn, &QPushButton::clicked, m_store, &DataStore::syncFromServer);
  connect(m_pushBtn, &QPushButton::clicked, m_store, &DataStore::pushToServer);
  connect(m_logoutBtn, &QPushButton::clicked, this, [this]() {
    m_store->logout();
    refreshSignedInBanner();
  });

  syncRow->addWidget(m_syncNowBtn);
  syncRow->addWidget(m_pushBtn);
  syncRow->addWidget(m_logoutBtn);
  root->addLayout(syncRow);

  m_tabs = new QTabWidget;

  auto* loginPage = new QWidget;
  auto* loginForm = new QFormLayout(loginPage);
  m_loginUser = new QLineEdit;
  m_loginPass = new QLineEdit;
  m_loginPass->setEchoMode(QLineEdit::Password);
  auto* loginBtn = new QPushButton("Sign In & Sync");
  loginBtn->setProperty("primary", true);
  connect(loginBtn, &QPushButton::clicked, this, [this]() {
    m_feedbackLbl->setText("Signing in...");
    m_store->login(m_loginUser->text().trimmed(), m_loginPass->text());
  });
  loginForm->addRow("Username:", m_loginUser);
  loginForm->addRow("Password:", m_loginPass);
  loginForm->addRow("", loginBtn);
  m_tabs->addTab(loginPage, "Sign In");

  auto* regPage = new QWidget;
  auto* regForm = new QFormLayout(regPage);
  m_regDisplay = new QLineEdit;
  m_regUser = new QLineEdit;
  m_regPass = new QLineEdit;
  m_regPass->setEchoMode(QLineEdit::Password);
  auto* regBtn = new QPushButton("Create Account");
  regBtn->setProperty("accent", "emerald");
  connect(regBtn, &QPushButton::clicked, this, [this]() {
    m_feedbackLbl->setText("Registering account...");
    m_store->registerAccount(m_regDisplay->text().trimmed(), m_regUser->text().trimmed(), m_regPass->text());
  });
  regForm->addRow("Display Name:", m_regDisplay);
  regForm->addRow("Username:", m_regUser);
  regForm->addRow("Password:", m_regPass);
  regForm->addRow("", regBtn);
  m_tabs->addTab(regPage, "Register");

  root->addWidget(m_tabs);

  m_feedbackLbl = new QLabel;
  m_feedbackLbl->setWordWrap(true);
  m_feedbackLbl->setProperty("muted", true);
  root->addWidget(m_feedbackLbl);

  connect(m_store, &DataStore::authChanged, this, [this](bool ok, const QString& msg) {
    m_feedbackLbl->setText(msg);
    refreshSignedInBanner();
    if (ok && m_store->state().authToken.size() > 5) {
      m_feedbackLbl->setStyleSheet("color: #34d399;");
    }
  });

  auto* closeRow = new QHBoxLayout;
  closeRow->addStretch();
  auto* closeBtn = new QPushButton("Close");
  connect(closeBtn, &QPushButton::clicked, this, &QDialog::accept);
  closeRow->addWidget(closeBtn);
  root->addLayout(closeRow);

  refreshSignedInBanner();
}

void AuthDialog::refreshSignedInBanner() {
  const auto& st = m_store->state();
  const bool signedIn = !st.authToken.isEmpty() && !st.username.isEmpty();
  m_syncNowBtn->setEnabled(signedIn);
  m_pushBtn->setEnabled(signedIn);
  m_logoutBtn->setEnabled(signedIn);

  if (signedIn) {
    m_accountBanner->setText(QString("Signed in as %1 (@%2) — syncing with %3")
                               .arg(st.displayName, st.username, st.settings.serverUrl));
  } else {
    m_accountBanner->setText(QString("Local-first mode (%1). Sign in to sync with %2.")
                               .arg(m_store->localStateFilePath(), st.settings.serverUrl));
  }
}

} // namespace deepstudy
