#include "ui/MemeFocusView.h"
#include "ai/OllamaClient.h"
#include "core/DataStore.h"
#include <QDateTime>
#include <QDir>
#include <QFileDialog>
#include <QFileInfo>
#include <QFormLayout>
#include <QFrame>
#include <QHBoxLayout>
#include <QPushButton>
#include <QSplitter>
#include <QStandardPaths>
#include <QUuid>
#include <QVBoxLayout>

namespace deepstudy {

MemeFocusView::MemeFocusView(DataStore* store, OllamaClient* ollama, QWidget* parent)
  : QWidget(parent), m_store(store), m_ollama(ollama) {
  auto* root = new QVBoxLayout(this);
  root->setContentsMargins(12, 12, 12, 12);
  root->setSpacing(12);

  // BANNER
  auto* bannerCard = new QFrame;
  bannerCard->setProperty("card", true);
  bannerCard->setStyleSheet("QFrame { background: #1e1024; border: 1px solid #9f1239; border-radius: 14px; }");
  auto* bannerLay = new QHBoxLayout(bannerCard);
  bannerLay->setContentsMargins(14, 12, 14, 12);
  auto* bannerText = new QLabel(
    "<b>MemeFocus — 100% Camera-Free Screen Accountability</b><br>"
    "No webcam used. Triggers strictly from captured screen AI distractions, unchanged screen inactivity, or window focus loss.");
  bannerText->setWordWrap(true);
  auto* testBtn = new QPushButton("Test Slacking Alert");
  testBtn->setProperty("accent", "rose");
  auto* chaosBtn = new QPushButton("Test CHAOS Mode");
  chaosBtn->setProperty("primary", true);
  connect(testBtn, &QPushButton::clicked, this, [this]() { emit testMemeRequested(false); });
  connect(chaosBtn, &QPushButton::clicked, this, [this]() { emit testMemeRequested(true); });
  bannerLay->addWidget(bannerText, 1);
  bannerLay->addWidget(testBtn);
  bannerLay->addWidget(chaosBtn);
  root->addWidget(bannerCard);

  auto* split = new QSplitter(Qt::Horizontal);

  // LEFT: Trigger Settings + Clip Library
  auto* leftW = new QWidget;
  auto* leftLay = new QVBoxLayout(leftW);
  leftLay->setContentsMargins(0, 0, 6, 0);

  auto* cfgCard = new QFrame;
  cfgCard->setProperty("card", true);
  auto* cfgLay = new QVBoxLayout(cfgCard);
  cfgLay->setContentsMargins(14, 12, 14, 12);
  auto* cfgHdr = new QLabel("Screen Triggers & Punishment Config");
  cfgHdr->setProperty("heading", true);
  cfgLay->addWidget(cfgHdr);

  m_enabledChk = new QCheckBox("Enable MemeFocus Accountability");
  m_aiTriggerChk = new QCheckBox("Trigger when AI Companion sees distraction on captured screen");
  m_idleTriggerChk = new QCheckBox("Trigger on unchanged static screen inactivity");
  m_focusLostChk = new QCheckBox("Trigger when DeepStudy window loses focus (strict reading lock)");
  m_chaosChk = new QCheckBox("CHAOS MODE (multi-video assault grid)");
  m_soundChk = new QCheckBox("Play roast video/audio sound");

  m_graceSpin = new QDoubleSpinBox;
  m_graceSpin->setRange(0.5, 15.0);
  m_graceSpin->setSingleStep(0.5);
  m_graceSpin->setSuffix(" sec warning grace");

  m_chaosCountSpin = new QSpinBox;
  m_chaosCountSpin->setRange(2, 6);
  m_chaosCountSpin->setSuffix(" simultaneous clips");

  auto* form = new QFormLayout;
  form->addRow("Grace Countdown:", m_graceSpin);
  form->addRow("Chaos Clip Count:", m_chaosCountSpin);

  cfgLay->addWidget(m_enabledChk);
  cfgLay->addWidget(m_aiTriggerChk);
  cfgLay->addWidget(m_idleTriggerChk);
  cfgLay->addWidget(m_focusLostChk);
  cfgLay->addWidget(m_chaosChk);
  cfgLay->addWidget(m_soundChk);
  cfgLay->addLayout(form);
  leftLay->addWidget(cfgCard);

  auto* libCard = new QFrame;
  libCard->setProperty("card", true);
  auto* libLay = new QVBoxLayout(libCard);
  libLay->setContentsMargins(14, 12, 14, 12);
  auto* libHdrRow = new QHBoxLayout;
  auto* libHdr = new QLabel("Meme Clip Pool (Check clips allowed to fire)");
  libHdr->setProperty("heading", true);
  auto* addClipBtn = new QPushButton("+ Add Custom Clip...");
  connect(addClipBtn, &QPushButton::clicked, this, &MemeFocusView::addCustomClips);
  libHdrRow->addWidget(libHdr);
  libHdrRow->addStretch();
  libHdrRow->addWidget(addClipBtn);
  libLay->addLayout(libHdrRow);

  m_clipsList = new QListWidget;
  m_clipsList->setStyleSheet("background:#090e1c; border:1px solid #1e293b; border-radius:8px;");
  libLay->addWidget(m_clipsList, 1);
  leftLay->addWidget(libCard, 1);

  // RIGHT: Custom Meme Maker + Caught Slacking Gallery
  auto* rightW = new QWidget;
  auto* rightLay = new QVBoxLayout(rightW);
  rightLay->setContentsMargins(6, 0, 0, 0);

  auto* makerCard = new QFrame;
  makerCard->setProperty("card", true);
  auto* makerLay = new QVBoxLayout(makerCard);
  makerLay->setContentsMargins(14, 12, 14, 12);
  auto* makerHdr = new QLabel("Custom Roast Meme Generator");
  makerHdr->setProperty("heading", true);
  makerLay->addWidget(makerHdr);

  auto* mForm = new QFormLayout;
  m_topEdit = new QLineEdit("LOCK IN RIGHT NOW");
  m_bottomEdit = new QLineEdit("YOUR GOALS ARE WAITING FOR YOU");
  m_reasonEdit = new QLineEdit("Manual roast generation");
  mForm->addRow("Top Caption:", m_topEdit);
  mForm->addRow("Bottom Caption:", m_bottomEdit);
  mForm->addRow("Context / Reason:", m_reasonEdit);
  makerLay->addLayout(mForm);

  auto* makerBtns = new QHBoxLayout;
  auto* aiCapBtn = new QPushButton("Draft Roast with Ollama");
  aiCapBtn->setProperty("accent", "cyan");
  auto* renderBtn = new QPushButton("Render & Add to Gallery");
  renderBtn->setProperty("primary", true);
  connect(aiCapBtn, &QPushButton::clicked, this, &MemeFocusView::generateAiCaption);
  connect(renderBtn, &QPushButton::clicked, this, &MemeFocusView::generateCustomMeme);
  makerBtns->addWidget(aiCapBtn);
  makerBtns->addWidget(renderBtn);
  makerLay->addLayout(makerBtns);

  m_makerPreviewLbl = new QLabel("Preview rendered meme here");
  m_makerPreviewLbl->setAlignment(Qt::AlignCenter);
  m_makerPreviewLbl->setMinimumHeight(180);
  m_makerPreviewLbl->setStyleSheet("background:#050811; border:1px solid #1e293b; border-radius:8px; color:#64748b;");
  makerLay->addWidget(m_makerPreviewLbl);
  rightLay->addWidget(makerCard);

  auto* galCard = new QFrame;
  galCard->setProperty("card", true);
  auto* galLay = new QVBoxLayout(galCard);
  galLay->setContentsMargins(14, 12, 14, 12);
  auto* galHdr = new QLabel("Caught Slacking Meme Gallery");
  galHdr->setProperty("heading", true);
  m_galleryList = new QListWidget;
  m_galleryList->setViewMode(QListView::IconMode);
  m_galleryList->setIconSize(QSize(190, 120));
  m_galleryList->setResizeMode(QListView::Adjust);
  m_galleryList->setSpacing(10);
  m_galleryList->setStyleSheet("background:#090e1c; border:1px solid #1e293b; border-radius:8px;");
  galLay->addWidget(galHdr);
  galLay->addWidget(m_galleryList, 1);
  rightLay->addWidget(galCard, 1);

  split->addWidget(leftW);
  split->addWidget(rightW);
  split->setStretchFactor(0, 5);
  split->setStretchFactor(1, 5);
  root->addWidget(split, 1);

  for (auto* chk : {m_enabledChk, m_aiTriggerChk, m_idleTriggerChk, m_focusLostChk, m_chaosChk, m_soundChk}) {
    connect(chk, &QCheckBox::toggled, this, &MemeFocusView::saveConfig);
  }
  connect(m_graceSpin, qOverload<double>(&QDoubleSpinBox::valueChanged), this, &MemeFocusView::saveConfig);
  connect(m_chaosCountSpin, qOverload<int>(&QSpinBox::valueChanged), this, &MemeFocusView::saveConfig);
  connect(m_clipsList, &QListWidget::itemChanged, this, &MemeFocusView::saveConfig);

  refresh();
  reloadClipLibrary();
}

void MemeFocusView::refresh() {
  const auto& cfg = m_store->state().settings.memeFocus;
  const QSignalBlocker b1(m_enabledChk);
  const QSignalBlocker b2(m_aiTriggerChk);
  const QSignalBlocker b3(m_idleTriggerChk);
  const QSignalBlocker b4(m_focusLostChk);
  const QSignalBlocker b5(m_chaosChk);
  const QSignalBlocker b6(m_soundChk);
  const QSignalBlocker b7(m_graceSpin);
  const QSignalBlocker b8(m_chaosCountSpin);

  m_enabledChk->setChecked(cfg.enabled);
  m_aiTriggerChk->setChecked(cfg.triggerOnAiDistraction);
  m_idleTriggerChk->setChecked(cfg.triggerOnInactive);
  m_focusLostChk->setChecked(cfg.triggerOnFocusLost);
  m_chaosChk->setChecked(cfg.chaosMode);
  m_soundChk->setChecked(cfg.soundEnabled);
  m_graceSpin->setValue(cfg.gracePeriodSec);
  m_chaosCountSpin->setValue(cfg.chaosCount);
}

void MemeFocusView::saveConfig() {
  auto& cfg = m_store->state().settings.memeFocus;
  cfg.enabled = m_enabledChk->isChecked();
  cfg.triggerOnAiDistraction = m_aiTriggerChk->isChecked();
  cfg.triggerOnInactive = m_idleTriggerChk->isChecked();
  cfg.triggerOnFocusLost = m_focusLostChk->isChecked();
  cfg.chaosMode = m_chaosChk->isChecked();
  cfg.soundEnabled = m_soundChk->isChecked();
  cfg.gracePeriodSec = m_graceSpin->value();
  cfg.chaosCount = m_chaosCountSpin->value();

  cfg.disabledClipIds.clear();
  for (int i = 0; i < m_clipsList->count(); ++i) {
    QListWidgetItem* item = m_clipsList->item(i);
    if (item && item->checkState() == Qt::Unchecked) {
      cfg.disabledClipIds.insert(item->data(Qt::UserRole).toString());
    }
  }
  m_store->saveLocal();
}

void MemeFocusView::reloadClipLibrary() {
  m_allClips = MemeGenerator::discoverBuiltInClips();

  // Also load custom clips from user data dir
  const QString customDirPath = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + "/custom_memes";
  QDir customDir(customDirPath);
  if (customDir.exists()) {
    const auto entries = customDir.entryInfoList(
      {"*.mp4", "*.webm", "*.mkv", "*.png", "*.jpg", "*.jpeg", "*.gif", "*.mp3", "*.wav"},
      QDir::Files, QDir::Name);
    for (const QFileInfo& fi : entries) {
      MemeClip c;
      c.id = "custom_" + fi.fileName();
      c.name = "[Custom] " + fi.completeBaseName();
      c.fileName = fi.fileName();
      c.localPath = fi.absoluteFilePath();
      c.isCustom = true;
      const QString ext = fi.suffix().toLower();
      c.kind = (ext == "mp3" || ext == "wav") ? "audio" : ((ext == "png" || ext == "jpg" || ext == "jpeg" || ext == "gif") ? "image" : "video");
      m_allClips.append(c);
    }
  }

  const QSignalBlocker blocker(m_clipsList);
  m_clipsList->clear();
  const auto& disabled = m_store->state().settings.memeFocus.disabledClipIds;
  for (const auto& clip : m_allClips) {
    auto* item = new QListWidgetItem(QString("[%1] %2").arg(clip.kind.toUpper(), clip.name));
    item->setData(Qt::UserRole, clip.id);
    item->setFlags(item->flags() | Qt::ItemIsUserCheckable);
    item->setCheckState(disabled.contains(clip.id) ? Qt::Unchecked : Qt::Checked);
    m_clipsList->addItem(item);
  }
}

void MemeFocusView::addCustomClips() {
  const QStringList files = QFileDialog::getOpenFileNames(
    this, "Add Custom Roast Videos / Memes / Audio", {},
    "Media (*.mp4 *.webm *.mkv *.png *.jpg *.jpeg *.gif *.mp3 *.wav)");
  if (files.isEmpty()) return;

  const QString customDirPath = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + "/custom_memes";
  QDir().mkpath(customDirPath);

  int copied = 0;
  for (const QString& src : files) {
    QFileInfo fi(src);
    const QString dst = customDirPath + "/" + fi.fileName();
    if (QFile::exists(dst)) QFile::remove(dst);
    if (QFile::copy(src, dst)) ++copied;
  }
  reloadClipLibrary();
  emit statusNotification(QString("Added %1 custom meme clip(s).").arg(copied), "success");
}

QList<MemeClip> MemeFocusView::activeEnabledClips() const {
  const auto& disabled = m_store->state().settings.memeFocus.disabledClipIds;
  QList<MemeClip> out;
  for (const auto& clip : m_allClips) {
    if (!disabled.contains(clip.id)) out.append(clip);
  }
  return out;
}

void MemeFocusView::generateAiCaption() {
  const Course* c = m_store->activeCourse();
  const QString subject = c ? c->title : "Your Study Goal";
  const QString reason = m_reasonEdit->text().trimmed();
  emit statusNotification("Asking Ollama for a savage study roast caption...", "info");
  connect(m_ollama, &OllamaClient::roastCaptionReady, this,
          [this](const QString& top, const QString& bottom) {
    m_topEdit->setText(top);
    m_bottomEdit->setText(bottom);
  }, Qt::SingleShotConnection);
  m_ollama->generateRoastCaption(subject, reason);
}

void MemeFocusView::generateCustomMeme() {
  const QImage img = MemeGenerator::renderMemeImage(
    m_topEdit->text().trimmed(), m_bottomEdit->text().trimmed(), m_reasonEdit->text().trimmed());

  m_makerPreviewLbl->setPixmap(QPixmap::fromImage(img).scaled(
    m_makerPreviewLbl->size() - QSize(8, 8), Qt::KeepAspectRatio, Qt::SmoothTransformation));

  GeneratedMeme m;
  m.id = QUuid::createUuid().toString(QUuid::WithoutBraces).left(10);
  m.timestamp = QDateTime::currentDateTime().toString("hh:mm:ss AP");
  m.topText = m_topEdit->text().trimmed();
  m.bottomText = m_bottomEdit->text().trimmed();
  m.source = "manual";
  m.reason = m_reasonEdit->text().trimmed();
  m.image = img;
  addGeneratedMeme(m);
}

void MemeFocusView::addGeneratedMeme(const GeneratedMeme& meme) {
  m_gallery.prepend(meme);
  auto* item = new QListWidgetItem(
    QIcon(QPixmap::fromImage(meme.image)),
    QString("%1 — %2").arg(meme.timestamp, meme.topText.left(28)));
  m_galleryList->insertItem(0, item);
  while (m_galleryList->count() > 24) {
    delete m_galleryList->takeItem(m_galleryList->count() - 1);
  }
}

} // namespace deepstudy
