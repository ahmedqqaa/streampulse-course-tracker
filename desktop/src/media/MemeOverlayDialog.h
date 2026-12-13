#pragma once

#include "core/Models.h"
#include "media/MemeGenerator.h"
#include <QAudioOutput>
#include <QDialog>
#include <QGridLayout>
#include <QLabel>
#include <QList>
#include <QMediaPlayer>
#include <QTimer>
#include <QVideoWidget>

namespace deepstudy {

class MemeOverlayDialog : public QObject {
  Q_OBJECT

public:
  explicit MemeOverlayDialog(QObject* parent = nullptr);
  ~MemeOverlayDialog() override;

  void trigger(const MemeFocusConfig& cfg, const QList<MemeClip>& activeClips,
               const Course* activeCourse, const QString& source, const QString& reason,
               const QString& subject, const QString& topic, bool forceImmediate = false,
               bool forceChaos = false);
  void updateRoastCaption(const QString& topText, const QString& bottomText);
  void dismiss();

  bool isActive() const { return m_phase != Phase::Idle; }

signals:
  void memeGenerated(const GeneratedMeme& meme);
  void dismissed();

private:
  enum class Phase { Idle, Warning, Punished };

  void showWarningWindow(double graceSec, const QString& source, const QString& reason);
  void enterPunishWindow();
  void stopMediaPlayers();

  Phase m_phase = Phase::Idle;
  QTimer m_warningTimer;
  double m_warningRemaining = 0.0;

  MemeFocusConfig m_cfg;
  QList<MemeClip> m_clips;
  QString m_source;
  QString m_reason;
  QString m_subject;
  QString m_topic;
  bool m_forceChaos = false;

  QDialog* m_warningDlg = nullptr;
  QLabel* m_warnCountLbl = nullptr;
  QLabel* m_warnReasonLbl = nullptr;

  QDialog* m_punishDlg = nullptr;
  QLabel* m_punishBadgeLbl = nullptr;
  QLabel* m_punishRoastLbl = nullptr;
  QLabel* m_punishMemeImgLbl = nullptr;
  QWidget* m_stageWidget = nullptr;

  QList<QMediaPlayer*> m_players;
  QList<QAudioOutput*> m_audioOutputs;
};

} // namespace deepstudy
