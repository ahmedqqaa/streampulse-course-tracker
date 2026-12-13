#include "ui/SettingsDialog.h"
#include "ai/OllamaClient.h"
#include "core/DataStore.h"
#include <QFileDialog>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QMessageBox>
#include <QVBoxLayout>

namespace deepstudy {

SettingsDialog::SettingsDialog(DataStore* store, OllamaClient* ollama, QWidget* parent)
  : QDialog(parent), m_store(store), m_ollama(ollama) {
  setWindowTitle("DeepStudy — Settings & Backups");
  setMinimumWidth(520);

  const auto& s = m_store->state().settings;

  auto* root = new QVBoxLayout(this);
  root->setSpacing(12);

  auto* heading = new QLabel("DeepStudy Configuration");
  heading->setProperty("heading", true);
  root->addWidget(heading);

  auto* form = new QFormLayout;
  m_goalHoursSpin = new QDoubleSpinBox;
  m_goalHoursSpin->setRange(0.25, 16.0);
  m_goalHoursSpin->setSingleStep(0.25);
  m_goalHoursSpin->setSuffix(" hrs/day");
  m_goalHoursSpin->setValue(s.dailyGoalHours);

  m_ollamaUrlEdit = new QLineEdit(s.ollamaUrl);
  m_visionModelEdit = new QLineEdit(s.visionModel);
  m_serverUrlEdit = new QLineEdit(s.serverUrl);
  m_geminiKeyEdit = new QLineEdit(s.geminiApiKey);
  m_geminiKeyEdit->setEchoMode(QLineEdit::PasswordEchoOnEdit);
  m_geminiKeyEdit->setPlaceholderText("Optional fallback Gemini API key");

  m_soundCheck = new QCheckBox("Enable chime and roast audio alerts");
  m_soundCheck->setChecked(s.soundEffects);

  form->addRow("Daily Study Goal:", m_goalHoursSpin);
  form->addRow("Local Ollama URL:", m_ollamaUrlEdit);
  form->addRow("Vision Model:", m_visionModelEdit);
  form->addRow("Sync Server URL:", m_serverUrlEdit);
  form->addRow("Gemini API Key (Optional):", m_geminiKeyEdit);
  form->addRow("", m_soundCheck);
  root->addLayout(form);

  auto* testRow = new QHBoxLayout;
  auto* testBtn = new QPushButton("Test Ollama Connection");
  testBtn->setProperty("accent", "cyan");
  m_ollamaStatusLbl = new QLabel("Not checked yet");
  m_ollamaStatusLbl->setProperty("muted", true);
  connect(testBtn, &QPushButton::clicked, this, [this]() {
    m_ollama->setBaseUrl(m_ollamaUrlEdit->text().trimmed());
    m_ollama->setModel(m_visionModelEdit->text().trimmed());
    m_ollamaStatusLbl->setText("Checking Ollama...");
    m_ollama->checkStatus();
  });
  connect(m_ollama, &OllamaClient::statusChecked, this, [this](bool ok, bool found, const QString& label) {
    m_ollamaStatusLbl->setText(label);
    m_ollamaStatusLbl->setStyleSheet(ok ? (found ? "color:#34d399;" : "color:#fbbf24;") : "color:#f43f5e;");
  });
  testRow->addWidget(testBtn);
  testRow->addWidget(m_ollamaStatusLbl, 1);
  root->addLayout(testRow);

  auto* backupRow = new QHBoxLayout;
  auto* exportBtn = new QPushButton("Export JSON Backup...");
  auto* importBtn = new QPushButton("Import & Merge Backup...");
  connect(exportBtn, &QPushButton::clicked, this, &SettingsDialog::exportJson);
  connect(importBtn, &QPushButton::clicked, this, &SettingsDialog::importJson);
  backupRow->addWidget(exportBtn);
  backupRow->addWidget(importBtn);
  root->addLayout(backupRow);

  m_backupStatusLbl = new QLabel(QString("Local Storage: %1").arg(m_store->localStateFilePath()));
  m_backupStatusLbl->setProperty("muted", true);
  m_backupStatusLbl->setWordWrap(true);
  root->addWidget(m_backupStatusLbl);

  auto* btnRow = new QHBoxLayout;
  btnRow->addStretch();
  auto* cancelBtn = new QPushButton("Cancel");
  auto* saveBtn = new QPushButton("Save Settings");
  saveBtn->setProperty("primary", true);
  connect(cancelBtn, &QPushButton::clicked, this, &QDialog::reject);
  connect(saveBtn, &QPushButton::clicked, this, &SettingsDialog::saveAndClose);
  btnRow->addWidget(cancelBtn);
  btnRow->addWidget(saveBtn);
  root->addLayout(btnRow);
}

void SettingsDialog::saveAndClose() {
  auto& s = m_store->state().settings;
  s.dailyGoalHours = m_goalHoursSpin->value();
  s.ollamaUrl = m_ollamaUrlEdit->text().trimmed();
  s.visionModel = m_visionModelEdit->text().trimmed();
  s.serverUrl = m_serverUrlEdit->text().trimmed();
  s.geminiApiKey = m_geminiKeyEdit->text().trimmed();
  s.soundEffects = m_soundCheck->isChecked();

  m_ollama->setBaseUrl(s.ollamaUrl);
  m_ollama->setModel(s.visionModel);
  m_store->saveLocal();
  m_store->pushToServer();
  emit m_store->dataChanged();
  accept();
}

void SettingsDialog::exportJson() {
  const QString path = QFileDialog::getSaveFileName(this, "Export DeepStudy Backup", "deepstudy-backup.json", "JSON (*.json)");
  if (path.isEmpty()) return;
  QString err;
  if (m_store->exportBackup(path, err)) {
    m_backupStatusLbl->setText(QString("Exported backup cleanly to %1").arg(path));
  } else {
    QMessageBox::warning(this, "Export Failed", err);
  }
}

void SettingsDialog::importJson() {
  const QString path = QFileDialog::getOpenFileName(this, "Import DeepStudy Backup", {}, "JSON (*.json)");
  if (path.isEmpty()) return;
  QString err;
  if (m_store->importBackup(path, err)) {
    m_backupStatusLbl->setText(QString("Merged backup safely from %1").arg(path));
  } else {
    QMessageBox::warning(this, "Import Failed", err);
  }
}

} // namespace deepstudy
