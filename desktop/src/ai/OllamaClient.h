#pragma once

#include "core/Models.h"
#include <QImage>
#include <QNetworkAccessManager>
#include <QObject>

namespace deepstudy {

struct RecallQuestion {
  QString id;
  QString topic;
  QString question;
  QStringList keyPoints;
};

struct RecallEvalItem {
  QString questionId;
  int score = 0;
  QString feedback;
  QStringList missingConcepts;
};

struct RecallEvalSummary {
  int overallScore = 0;
  QString summaryFeedback;
  QList<RecallEvalItem> evaluations;
};

class OllamaClient : public QObject {
  Q_OBJECT

public:
  explicit OllamaClient(QObject* parent = nullptr);

  void setBaseUrl(const QString& url) { m_baseUrl = url; }
  void setModel(const QString& model) { m_model = model; }
  bool isAvailable() const { return m_available; }

  void checkStatus();
  void classifyScreenFrame(const QImage& frame, const Course* activeCourse);
  void generateRecallQuestions(const QStringList& topics);
  void evaluateRecallAnswers(const QList<RecallQuestion>& questions, const QStringList& studentAnswers);
  void generateRoastCaption(const QString& subject, const QString& reasonOrTopic);

  static ActivityObservation parseClassificationJson(const QJsonObject& rawChatReply);
  static QJsonObject extractJsonObjectFromText(const QString& text);

signals:
  void statusChecked(bool available, bool modelFound, const QString& statusLabel);
  void frameClassified(const ActivityObservation& observation, const QString& errorMsg);
  void recallQuestionsReady(const QString& title, const QList<RecallQuestion>& questions, const QString& errorMsg);
  void recallEvaluated(const RecallEvalSummary& summary, const QString& errorMsg);
  void roastCaptionReady(const QString& topText, const QString& bottomText);

private:
  QNetworkAccessManager m_net;
  QString m_baseUrl = "http://127.0.0.1:11434";
  QString m_model = "qwen3.5:0.8b";
  bool m_available = false;
};

} // namespace deepstudy
