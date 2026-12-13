#include "ai/OllamaClient.h"

#include <QBuffer>
#include <QDateTime>
#include <QJsonArray>
#include <QJsonDocument>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>

namespace deepstudy {

OllamaClient::OllamaClient(QObject* parent) : QObject(parent) {}

QJsonObject OllamaClient::extractJsonObjectFromText(const QString& text) {
  if (text.trimmed().isEmpty()) return {};
  QJsonDocument doc = QJsonDocument::fromJson(text.toUtf8());
  if (doc.isObject()) return doc.object();

  const int first = text.indexOf('{');
  const int last = text.lastIndexOf('}');
  if (first != -1 && last > first) {
    doc = QJsonDocument::fromJson(text.mid(first, last - first + 1).toUtf8());
    if (doc.isObject()) return doc.object();
  }
  return {};
}

ActivityObservation OllamaClient::parseClassificationJson(const QJsonObject& rawChatReply) {
  ActivityObservation obs;
  obs.id = QString("act_%1").arg(QDateTime::currentMSecsSinceEpoch());
  obs.timestamp = QDateTime::currentDateTime().toString("hh:mm:ss AP");

  const QString content = rawChatReply.value("message").toObject().value("content").toString(
      rawChatReply.value("response").toString());
  const QJsonObject parsed = extractJsonObjectFromText(content);
  if (parsed.isEmpty()) {
    obs.activityType = "UNKNOWN";
    obs.isStudyRelated = false;
    obs.confidence = 0.0;
    obs.reason = "Invalid JSON response from Ollama";
    return obs;
  }

  static const QStringList kValid = {
      "READING", "FOCUSED_STUDY", "EDUCATIONAL_VIDEO", "NOTE_TAKING",
      "PROBLEM_SOLVING", "DISTRACTION", "BREAK", "INACTIVE", "UNKNOWN"};

  QString act = parsed.value("activity_type").toString("UNKNOWN").toUpper().trimmed();
  if (!kValid.contains(act)) act = "UNKNOWN";

  const QString subject = parsed.value("subject").toString("Unknown").trimmed();
  const QString topic = parsed.value("topic").toString("Unverified").trimmed();
  bool isStudy = parsed.contains("is_study_related") ? parsed.value("is_study_related").toBool(false) : false;
  const QString reason = parsed.value("reason").toString().trimmed();
  QStringList ev;
  for (const auto& v : parsed.value("evidence").toArray()) ev.append(v.toString());

  const QString combined = QString("%1 %2 %3 %4").arg(subject, topic, reason, ev.join(' ')).toLower();
  static const QStringList kSelfCues = {
      "deepstudy", "streampulse", "study companion", "ai study monitor", "memefocus", "active course progress"};
  for (const QString& kw : kSelfCues) {
    if (combined.contains(kw)) {
      act = "INACTIVE";
      isStudy = false;
      break;
    }
  }

  if (act == "DISTRACTION" || act == "BREAK" || act == "INACTIVE" || act == "UNKNOWN") {
    isStudy = false;
  }

  obs.activityType = act;
  obs.subject = subject;
  obs.topic = topic;
  obs.isStudyRelated = isStudy;
  const QString eng = parsed.value("engagement").toString("UNKNOWN").toUpper();
  obs.engagement = (eng == "ACTIVE" || eng == "PASSIVE") ? eng : "UNKNOWN";
  obs.confidence = parsed.contains("confidence") ? qBound(0.0, parsed.value("confidence").toDouble(0.5), 1.0) : 0.5;
  obs.pageNumber = qMax(0, parsed.value("page_number").toInt(0));
  obs.totalPages = qMax(0, parsed.value("total_pages").toInt(0));
  obs.evidence = ev;
  obs.reason = reason;
  return obs;
}

void OllamaClient::checkStatus() {
  QNetworkRequest req(QUrl(m_baseUrl + "/api/tags"));
  req.setTransferTimeout(4000);
  QNetworkReply* reply = m_net.get(req);
  connect(reply, &QNetworkReply::finished, this, [this, reply]() {
    reply->deleteLater();
    if (reply->error() != QNetworkReply::NoError) {
      m_available = false;
      emit statusChecked(false, false, "Ollama Offline (" + m_baseUrl + ")");
      return;
    }
    const QJsonObject obj = QJsonDocument::fromJson(reply->readAll()).object();
    bool modelFound = false;
    for (const auto& v : obj.value("models").toArray()) {
      const QString name = v.toObject().value("name").toString();
      if (name.contains("qwen3.5:0.8b") || name.contains(m_model)) modelFound = true;
    }
    m_available = true;
    emit statusChecked(true, modelFound, modelFound ? QString("Ollama: %1 Ready").arg(m_model) : "Ollama Connected");
  });
}

void OllamaClient::classifyScreenFrame(const QImage& frame, const Course* activeCourse) {
  QByteArray jpgBytes;
  QBuffer buf(&jpgBytes);
  buf.open(QIODevice::WriteOnly);
  frame.save(&buf, "JPEG", 75);
  const QString b64 = QString::fromLatin1(jpgBytes.toBase64());

  QString courseHint;
  if (activeCourse) {
    if (activeCourse->type == CourseType::Pdf) {
      courseHint = QString(" The student is tracking a PDF titled \"%1\" (%2 pages, last recorded page %3).")
                       .arg(activeCourse->title).arg(activeCourse->totalPages).arg(activeCourse->currentPage);
    } else if (activeCourse->type == CourseType::General) {
      courseHint = QString(" The student is studying \"%1\" (General Study).").arg(activeCourse->title);
    } else {
      courseHint = QString(" The student is tracking video course \"%1\".").arg(activeCourse->title);
    }
  }

  const QString sysPrompt =
      "You are a strict, skeptical visual study-activity classifier. Analyze ONLY what is clearly visible on screen right now. "
      "Classify PDF readers, textbooks, research papers, documentation, and technical books as activity_type: \"READING\" (or \"FOCUSED_STUDY\"), is_study_related: true. "
      "Classify coding, math, spreadsheets exercises, or problem sets as \"PROBLEM_SOLVING\", is_study_related: true. "
      "Classify active Obsidian/Notion/handwritten note-taking as \"NOTE_TAKING\", is_study_related: true. "
      "Classify VLC/YouTube playing an educational lecture as \"EDUCATIONAL_VIDEO\", is_study_related: true. "
      "Classify social media, YouTube homepages/shorts/entertainment, gaming, messaging, shopping, or unrelated browsing as \"DISTRACTION\", is_study_related: false. "
      "Classify blank desktops, lock screens, idle screens, or the DeepStudy / Study Companion tracker window itself as \"INACTIVE\", is_study_related: false. "
      "If unsure what is on screen, use \"UNKNOWN\", is_study_related: false." + courseHint + " Return valid JSON.";

  QJsonObject format{
      {"type", "object"},
      {"properties", QJsonObject{
                         {"activity_type", QJsonObject{{"type", "string"}}},
                         {"subject", QJsonObject{{"type", "string"}}},
                         {"topic", QJsonObject{{"type", "string"}}},
                         {"is_study_related", QJsonObject{{"type", "boolean"}}},
                         {"engagement", QJsonObject{{"type", "string"}}},
                         {"confidence", QJsonObject{{"type", "number"}}},
                         {"page_number", QJsonObject{{"type", "integer"}}},
                         {"total_pages", QJsonObject{{"type", "integer"}}},
                         {"evidence", QJsonObject{{"type", "array"}, {"items", QJsonObject{{"type", "string"}}}}},
                         {"reason", QJsonObject{{"type", "string"}}},
                     }},
      {"required", QJsonArray{"activity_type", "subject", "topic", "is_study_related", "engagement", "confidence", "evidence", "reason"}},
  };

  QJsonObject payload{
      {"model", m_model},
      {"think", false},
      {"stream", false},
      {"format", format},
      {"options", QJsonObject{{"temperature", 0.1}, {"num_ctx", 2048}, {"num_predict", 256}}},
      {"messages", QJsonArray{
                       QJsonObject{{"role", "system"}, {"content", sysPrompt}},
                       QJsonObject{{"role", "user"}, {"content", "Classify this captured screen accurately and list concrete visual evidence."}, {"images", QJsonArray{b64}}},
                   }},
  };

  QNetworkRequest req(QUrl(m_baseUrl + "/api/chat"));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  req.setTransferTimeout(120000);
  QNetworkReply* reply = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));
  connect(reply, &QNetworkReply::finished, this, [this, reply]() {
    reply->deleteLater();
    if (reply->error() != QNetworkReply::NoError) {
      ActivityObservation unk;
      unk.activityType = "UNKNOWN";
      unk.isStudyRelated = false;
      unk.confidence = 0.0;
      unk.reason = reply->errorString();
      emit frameClassified(unk, reply->errorString());
      return;
    }
    const QJsonObject raw = QJsonDocument::fromJson(reply->readAll()).object();
    emit frameClassified(parseClassificationJson(raw), QString());
  });
}

void OllamaClient::generateRecallQuestions(const QStringList& topics) {
  const QString topicList = topics.isEmpty() ? "Core Concepts" : topics.mid(0, 5).join(", ");
  QJsonObject payload{
      {"model", m_model},
      {"think", false},
      {"stream", false},
      {"options", QJsonObject{{"temperature", 0.2}, {"num_ctx", 2048}, {"num_predict", 512}}},
      {"messages", QJsonArray{
                       QJsonObject{{"role", "system"}, {"content", "You are an academic examiner. Generate exactly 3 short active recall questions as JSON: {\"title\":\"...\",\"questions\":[{\"id\":\"q1\",\"topic\":\"...\",\"question\":\"...\",\"keyPoints\":[\"...\"]}]}"}},
                       QJsonObject{{"role", "user"}, {"content", "Generate 3 active recall questions for: " + topicList}},
                   }},
  };
  QNetworkRequest req(QUrl(m_baseUrl + "/api/chat"));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  req.setTransferTimeout(90000);
  QNetworkReply* reply = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));
  connect(reply, &QNetworkReply::finished, this, [this, reply, topics]() {
    reply->deleteLater();
    QList<RecallQuestion> out;
    QString title = "Active Recall Verification";
    if (reply->error() == QNetworkReply::NoError) {
      const QJsonObject raw = QJsonDocument::fromJson(reply->readAll()).object();
      const QJsonObject parsed = extractJsonObjectFromText(raw.value("message").toObject().value("content").toString());
      if (!parsed.value("title").toString().isEmpty()) title = parsed.value("title").toString();
      for (const auto& v : parsed.value("questions").toArray()) {
        const QJsonObject q = v.toObject();
        RecallQuestion rq{q.value("id").toString(), q.value("topic").toString(), q.value("question").toString(), {}};
        for (const auto& k : q.value("keyPoints").toArray()) rq.keyPoints.append(k.toString());
        if (!rq.question.isEmpty()) out.append(rq);
      }
    }
    if (out.isEmpty()) {
      const QString primary = topics.value(0, "Current Topic");
      out = {
          {"q1", primary, QString("Explain the core mechanisms and principles of %1 in your own words.").arg(primary), {"Core definition"}},
          {"q2", topics.value(1, primary), QString("What practical examples or problems apply to %1?").arg(topics.value(1, primary)), {"Application"}},
          {"q3", topics.value(2, primary), QString("What common mistakes should be avoided when working with %1?").arg(topics.value(2, primary)), {"Edge cases"}},
      };
    }
    emit recallQuestionsReady(title, out, reply->error() == QNetworkReply::NoError ? QString() : reply->errorString());
  });
}

void OllamaClient::evaluateRecallAnswers(const QList<RecallQuestion>& questions, const QStringList& studentAnswers) {
  QJsonArray qaArr;
  for (int i = 0; i < questions.size(); ++i) {
    qaArr.append(QJsonObject{
        {"questionId", questions[i].id},
        {"topic", questions[i].topic},
        {"question", questions[i].question},
        {"keyPoints", QJsonArray::fromStringList(questions[i].keyPoints)},
        {"studentAnswer", studentAnswers.value(i)},
    });
  }
  QJsonObject payload{
      {"model", m_model},
      {"think", false},
      {"stream", false},
      {"options", QJsonObject{{"temperature", 0.1}, {"num_ctx", 2048}, {"num_predict", 512}}},
      {"messages", QJsonArray{
                       QJsonObject{{"role", "system"}, {"content", "Score student recall answers 0-100 as JSON: {\"overallScore\":number,\"summaryFeedback\":\"...\",\"evaluations\":[{\"questionId\":\"...\",\"score\":number,\"feedback\":\"...\",\"missingConcepts\":[]}]}"}},
                       QJsonObject{{"role", "user"}, {"content", QString::fromUtf8(QJsonDocument(qaArr).toJson(QJsonDocument::Indented))}},
                   }},
  };

  QNetworkRequest req(QUrl(m_baseUrl + "/api/chat"));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  req.setTransferTimeout(90000);
  QNetworkReply* reply = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));
  connect(reply, &QNetworkReply::finished, this, [this, reply, questions, studentAnswers]() {
    reply->deleteLater();
    RecallEvalSummary summary;
    if (reply->error() == QNetworkReply::NoError) {
      const QJsonObject raw = QJsonDocument::fromJson(reply->readAll()).object();
      const QJsonObject parsed = extractJsonObjectFromText(raw.value("message").toObject().value("content").toString());
      if (!parsed.isEmpty()) {
        summary.overallScore = qBound(0, parsed.value("overallScore").toInt(0), 100);
        summary.summaryFeedback = parsed.value("summaryFeedback").toString();
        for (const auto& v : parsed.value("evaluations").toArray()) {
          const QJsonObject e = v.toObject();
          RecallEvalItem item{e.value("questionId").toString(), qBound(0, e.value("score").toInt(0), 100), e.value("feedback").toString(), {}};
          for (const auto& m : e.value("missingConcepts").toArray()) item.missingConcepts.append(m.toString());
          summary.evaluations.append(item);
        }
        emit recallEvaluated(summary, QString());
        return;
      }
    }
    int sum = 0;
    for (int i = 0; i < questions.size(); ++i) {
      const int s = studentAnswers.value(i).trimmed().size() > 15 ? 78 : 40;
      sum += s;
      summary.evaluations.append({questions[i].id, s, s >= 70 ? "Solid explanation." : "Add more specific technical detail.", {}});
    }
    summary.overallScore = questions.isEmpty() ? 0 : sum / questions.size();
    summary.summaryFeedback = "Offline evaluation completed.";
    emit recallEvaluated(summary, QString());
  });
}

void OllamaClient::generateRoastCaption(const QString& subject, const QString& reasonOrTopic) {
  QJsonObject payload{
      {"model", m_model},
      {"think", false},
      {"stream", false},
      {"options", QJsonObject{{"temperature", 0.7}, {"num_ctx", 1024}, {"num_predict", 80}}},
      {"messages", QJsonArray{
                       QJsonObject{{"role", "system"}, {"content", "Write short, funny Impact-style meme captions roasting a student caught slacking on screen instead of studying. Return JSON {\"top\":\"...\",\"bottom\":\"...\"} max 7 words each."}},
                       QJsonObject{{"role", "user"}, {"content", QString("Subject: \"%1\". Caught: \"%2\"").arg(subject, reasonOrTopic)}},
                   }},
  };
  QNetworkRequest req(QUrl(m_baseUrl + "/api/chat"));
  req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");
  req.setTransferTimeout(15000);
  QNetworkReply* reply = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));
  connect(reply, &QNetworkReply::finished, this, [this, reply]() {
    reply->deleteLater();
    if (reply->error() != QNetworkReply::NoError) return;
    const QJsonObject raw = QJsonDocument::fromJson(reply->readAll()).object();
    const QJsonObject p = extractJsonObjectFromText(raw.value("message").toObject().value("content").toString());
    const QString top = p.value("top").toString().trimmed().toUpper();
    const QString bottom = p.value("bottom").toString().trimmed().toUpper();
    if (!top.isEmpty() && !bottom.isEmpty()) emit roastCaptionReady(top, bottom);
  });
}

} // namespace deepstudy
