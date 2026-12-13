#pragma once

#include "core/Models.h"
#include "media/MemeGenerator.h"
#include <QCheckBox>
#include <QDoubleSpinBox>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QSpinBox>
#include <QWidget>

namespace deepstudy {

class DataStore;
class OllamaClient;

class MemeFocusView : public QWidget {
  Q_OBJECT

public:
  MemeFocusView(DataStore* store, OllamaClient* ollama, QWidget* parent = nullptr);

  QList<MemeClip> activeEnabledClips() const;
  void addGeneratedMeme(const GeneratedMeme& meme);
  void refresh();

signals:
  void testMemeRequested(bool chaosMode);
  void statusNotification(const QString& msg, const QString& level);

private slots:
  void saveConfig();
  void reloadClipLibrary();
  void addCustomClips();
  void generateCustomMeme();
  void generateAiCaption();

private:
  DataStore* m_store = nullptr;
  OllamaClient* m_ollama = nullptr;
  QList<MemeClip> m_allClips;
  QList<GeneratedMeme> m_gallery;

  QCheckBox* m_enabledChk = nullptr;
  QCheckBox* m_aiTriggerChk = nullptr;
  QCheckBox* m_idleTriggerChk = nullptr;
  QCheckBox* m_focusLostChk = nullptr;
  QCheckBox* m_chaosChk = nullptr;
  QCheckBox* m_soundChk = nullptr;
  QDoubleSpinBox* m_graceSpin = nullptr;
  QSpinBox* m_chaosCountSpin = nullptr;

  QListWidget* m_clipsList = nullptr;
  QLineEdit* m_topEdit = nullptr;
  QLineEdit* m_bottomEdit = nullptr;
  QLineEdit* m_reasonEdit = nullptr;
  QLabel* m_makerPreviewLbl = nullptr;
  QListWidget* m_galleryList = nullptr;
};

} // namespace deepstudy
