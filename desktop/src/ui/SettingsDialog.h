#pragma once

#include <QCheckBox>
#include <QDialog>
#include <QDoubleSpinBox>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>

namespace deepstudy {

class DataStore;
class OllamaClient;

class SettingsDialog : public QDialog {
  Q_OBJECT

public:
  SettingsDialog(DataStore* store, OllamaClient* ollama, QWidget* parent = nullptr);

private slots:
  void saveAndClose();
  void exportJson();
  void importJson();

private:
  DataStore* m_store = nullptr;
  OllamaClient* m_ollama = nullptr;

  QDoubleSpinBox* m_goalHoursSpin = nullptr;
  QLineEdit* m_ollamaUrlEdit = nullptr;
  QLineEdit* m_visionModelEdit = nullptr;
  QLineEdit* m_serverUrlEdit = nullptr;
  QLineEdit* m_geminiKeyEdit = nullptr;
  QCheckBox* m_soundCheck = nullptr;
  QLabel* m_ollamaStatusLbl = nullptr;
  QLabel* m_backupStatusLbl = nullptr;
};

} // namespace deepstudy
