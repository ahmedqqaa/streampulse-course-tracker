#include "media/MemeOverlayDialog.h"

#include <QApplication>
#include <QDateTime>
#include <QKeyEvent>
#include <QPushButton>
#include <QRandomGenerator>
#include <QUrl>
#include <QVBoxLayout>

namespace deepstudy {

MemeOverlayDialog::MemeOverlayDialog(QObject* parent) : QObject(parent) {
  m_warningTimer.setInterval(100);
  connect(&m_warningTimer, &QTimer::timeout, this, [this]() {
    m_warningRemaining = qMax(0.0, m_warningRemaining - 0.1);
    if (m_warnCountLbl) m_warnCountLbl->setText(QString("%1s").arg(m_warningRemaining, 0, 'f', 1));
    if (m_warningRemaining <= 0.0) {
      m_warningTimer.stop();
      enterPunishWindow();
    }
  });
}

MemeOverlayDialog::~MemeOverlayDialog() {
  dismiss();
}

void MemeOverlayDialog::trigger(const MemeFocusConfig& cfg, const QList<MemeClip>& activeClips,
                                const Course* activeCourse, const QString& source, const QString& reason,
                                const QString& subject, const QString& topic, bool forceImmediate,
                                bool forceChaos) {
  if (!cfg.enabled && !forceImmediate) return;
  if (!forceImmediate && m_phase != Phase::Idle) return;

  dismiss();
  m_cfg = cfg;
  m_clips = activeClips;
  m_source = source;
  m_reason = reason;
  m_subject = subject.isEmpty() && activeCourse ? activeCourse->title : subject;
  m_topic = topic;
  m_forceChaos = forceChaos || cfg.chaosMode;

  auto [top, bottom] = MemeGenerator::pickRoastCaptions(activeCourse, topic, m_subject);
  GeneratedMeme meme;
  meme.id = QString("meme_%1").arg(QDateTime::currentMSecsSinceEpoch());
  meme.timestamp = QDateTime::currentDateTime().toString("hh:mm:ss AP");
  meme.topText = top;
  meme.bottomText = bottom;
  meme.source = source;
  meme.reason = reason;
  meme.image = MemeGenerator::renderMemeImage(top, bottom, reason);
  emit memeGenerated(meme);

  if (m_cfg.soundEnabled) QApplication::beep();

  if (forceImmediate || cfg.gracePeriodSec <= 0.0) {
    enterPunishWindow();
  } else {
    showWarningWindow(cfg.gracePeriodSec, source, reason);
  }
}

void MemeOverlayDialog::showWarningWindow(double graceSec, const QString& source, const QString& reason) {
  m_phase = Phase::Warning;
  m_warningRemaining = graceSec;

  m_warningDlg = new QDialog();
  m_warningDlg->setWindowTitle("DeepStudy — Focus Warning");
  m_warningDlg->setWindowFlags(Qt::Dialog | Qt::WindowStaysOnTopHint);
  m_warningDlg->setMinimumWidth(420);
  m_warningDlg->setStyleSheet("QDialog { background-color: #1a0b12; border: 2px solid #f43f5e; border-radius: 14px; color: #f8fafc; }");

  auto* lay = new QVBoxLayout(m_warningDlg);
  lay->setSpacing(10);
  lay->setContentsMargins(20, 18, 20, 18);

  auto* hdr = new QLabel("LOCK BACK IN — FOCUS WARNING");
  hdr->setStyleSheet("font-size: 15px; font-weight: 800; color: #fb7185;");
  m_warnCountLbl = new QLabel(QString("%1s").arg(graceSec, 0, 'f', 1));
  m_warnCountLbl->setStyleSheet("font-size: 32px; font-weight: 900; font-family: monospace; color: #fbbf24;");
  m_warnCountLbl->setAlignment(Qt::AlignCenter);

  m_warnReasonLbl = new QLabel(QString("%1: %2").arg(source, reason));
  m_warnReasonLbl->setWordWrap(true);
  m_warnReasonLbl->setStyleSheet("color: #cbd5e1; font-size: 12px;");

  auto* btnOk = new QPushButton("Back to Studying (Cancel Alert)");
  btnOk->setStyleSheet("QPushButton { background-color: #10b981; color: #052e16; font-weight: 800; padding: 9px 14px; border-radius: 8px; }");
  connect(btnOk, &QPushButton::clicked, this, [this]() {
    dismiss();
    emit dismissed();
  });

  lay->addWidget(hdr, 0, Qt::AlignCenter);
  lay->addWidget(m_warnCountLbl);
  lay->addWidget(m_warnReasonLbl);
  lay->addWidget(btnOk);

  m_warningDlg->show();
  m_warningTimer.start();
}

void MemeOverlayDialog::enterPunishWindow() {
  m_warningTimer.stop();
  if (m_warningDlg) {
    m_warningDlg->close();
    m_warningDlg->deleteLater();
    m_warningDlg = nullptr;
  }

  m_phase = Phase::Punished;
  m_punishDlg = new QDialog();
  m_punishDlg->setWindowTitle("DeepStudy — MemeFocus Lock-In Alert");
  m_punishDlg->setWindowFlags(Qt::Dialog | Qt::WindowStaysOnTopHint);
  m_punishDlg->resize(980, 620);
  m_punishDlg->setStyleSheet("QDialog { background-color: #090d16; border: 2px solid #e11d48; color: #f8fafc; }");

  auto* root = new QVBoxLayout(m_punishDlg);
  root->setContentsMargins(18, 16, 18, 16);
  root->setSpacing(12);

  auto* topBar = new QHBoxLayout();
  m_punishBadgeLbl = new QLabel(m_forceChaos
                                    ? QString("CHAOS MODE (%1x CLIPS)").arg(qBound(2, m_cfg.chaosCount, 4))
                                    : "MEMEFOCUS LOCK-IN");
  m_punishBadgeLbl->setStyleSheet("background-color: #e11d48; color: white; font-weight: 800; padding: 5px 12px; border-radius: 12px; font-size: 12px;");

  m_punishRoastLbl = new QLabel(QString("%1 — %2").arg(m_source, m_reason));
  m_punishRoastLbl->setWordWrap(true);
  m_punishRoastLbl->setStyleSheet("color: #fda4af; font-weight: 700; font-size: 13px;");

  auto* btnClose = new QPushButton("I Am Locked Back In (Esc)");
  btnClose->setStyleSheet("QPushButton { background-color: #10b981; color: #052e16; font-weight: 800; padding: 8px 16px; border-radius: 8px; }");
  connect(btnClose, &QPushButton::clicked, this, [this]() {
    dismiss();
    emit dismissed();
  });

  topBar->addWidget(m_punishBadgeLbl);
  topBar->addWidget(m_punishRoastLbl, 1);
  topBar->addWidget(btnClose);
  root->addLayout(topBar);

  auto* body = new QHBoxLayout();
  body->setSpacing(14);

  m_stageWidget = new QWidget();
  auto* grid = new QGridLayout(m_stageWidget);
  grid->setSpacing(8);

  if (!m_clips.isEmpty()) {
    const int count = m_forceChaos ? qBound(2, m_cfg.chaosCount, 4) : 1;
    const int cols = (count > 1) ? 2 : 1;
    for (int i = 0; i < count; ++i) {
      const MemeClip& clip = m_forceChaos
          ? m_clips.at(i % m_clips.size())
          : m_clips.at(QRandomGenerator::global()->bounded(m_clips.size()));

      if (clip.kind == "image") {
        auto* lbl = new QLabel();
        lbl->setAlignment(Qt::AlignCenter);
        lbl->setStyleSheet("background-color: black; border: 2px solid #f43f5e; border-radius: 10px;");
        QPixmap px(clip.localPath);
        if (!px.isNull()) lbl->setPixmap(px.scaled(360, 240, Qt::KeepAspectRatio, Qt::SmoothTransformation));
        else lbl->setText(clip.name);
        grid->addWidget(lbl, i / cols, i % cols);
      } else {
        auto* vw = new QVideoWidget();
        vw->setMinimumSize(240, 180);
        vw->setStyleSheet("background-color: black; border: 2px solid #f43f5e;");
        auto* player = new QMediaPlayer(m_punishDlg);
        auto* audio = new QAudioOutput(m_punishDlg);
        audio->setMuted(!(m_cfg.soundEnabled && i == 0));
        audio->setVolume(0.7f);
        player->setAudioOutput(audio);
        if (clip.kind == "video") player->setVideoOutput(vw);
        player->setLoops(QMediaPlayer::Infinite);
        player->setSource(QUrl::fromLocalFile(clip.localPath));
        player->play();
        m_players.append(player);
        m_audioOutputs.append(audio);
        grid->addWidget(vw, i / cols, i % cols);
      }
    }
  } else {
    auto* emptyLbl = new QLabel("No media clips active — showing custom roast meme!");
    emptyLbl->setAlignment(Qt::AlignCenter);
    emptyLbl->setStyleSheet("color: #94a3b8; font-size: 13px;");
    grid->addWidget(emptyLbl, 0, 0);
  }

  m_punishMemeImgLbl = new QLabel();
  m_punishMemeImgLbl->setAlignment(Qt::AlignCenter);
  const QImage initialImg = MemeGenerator::renderMemeImage(
      m_subject.isEmpty() ? "STOP SLACKING" : m_subject.toUpper(),
      m_reason.toUpper(),
      m_source);
  m_punishMemeImgLbl->setPixmap(QPixmap::fromImage(initialImg).scaled(380, 280, Qt::KeepAspectRatio, Qt::SmoothTransformation));
  m_punishMemeImgLbl->setStyleSheet("border: 2px solid #fbbf24; border-radius: 12px; background-color: #020617;");

  body->addWidget(m_stageWidget, 3);
  body->addWidget(m_punishMemeImgLbl, 2);
  root->addLayout(body, 1);

  connect(m_punishDlg, &QDialog::rejected, this, [this]() {
    stopMediaPlayers();
    m_phase = Phase::Idle;
    emit dismissed();
  });

  m_punishDlg->show();
}

void MemeOverlayDialog::updateRoastCaption(const QString& topText, const QString& bottomText) {
  if (m_phase != Phase::Punished || !m_punishDlg) return;
  if (m_punishRoastLbl) m_punishRoastLbl->setText(QString("%1 — %2").arg(topText, bottomText));
  if (m_punishMemeImgLbl) {
    const QImage img = MemeGenerator::renderMemeImage(topText, bottomText, m_reason);
    m_punishMemeImgLbl->setPixmap(QPixmap::fromImage(img).scaled(380, 280, Qt::KeepAspectRatio, Qt::SmoothTransformation));
  }
}

void MemeOverlayDialog::stopMediaPlayers() {
  for (QMediaPlayer* p : m_players) {
    if (p) {
      p->stop();
      p->setSource(QUrl());
    }
  }
  m_players.clear();
  m_audioOutputs.clear();
}

void MemeOverlayDialog::dismiss() {
  m_warningTimer.stop();
  stopMediaPlayers();
  if (m_warningDlg) {
    m_warningDlg->close();
    m_warningDlg->deleteLater();
    m_warningDlg = nullptr;
  }
  if (m_punishDlg) {
    m_punishDlg->close();
    m_punishDlg->deleteLater();
    m_punishDlg = nullptr;
  }
  m_phase = Phase::Idle;
}

} // namespace deepstudy
