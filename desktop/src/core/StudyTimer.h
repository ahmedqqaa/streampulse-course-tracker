#pragma once

#include <QObject>
#include <QTimer>

namespace deepstudy {

class StudyTimer : public QObject {
  Q_OBJECT

public:
  enum class Mode { Stopwatch, Pomodoro };
  enum class Phase { Focus, Break };

  explicit StudyTimer(QObject* parent = nullptr);

  void setMode(Mode mode, int focusMinutes = 25, int breakMinutes = 5);
  void toggle();
  void reset();

  bool isRunning() const { return m_running; }
  Mode mode() const { return m_mode; }
  Phase phase() const { return m_phase; }
  qint64 focusSecondsElapsed() const { return m_elapsedFocusSec; }
  qint64 displaySeconds() const;
  int focusMinutes() const { return m_focusMin; }
  int breakMinutes() const { return m_breakMin; }
  QString statusText() const;

signals:
  void ticked();
  void phaseChanged(const QString& message);
  void stateChanged();

private slots:
  void onSecondElapsed();

private:
  QTimer m_timer;
  bool m_running = false;
  Mode m_mode = Mode::Pomodoro;
  Phase m_phase = Phase::Focus;
  int m_focusMin = 25;
  int m_breakMin = 5;
  qint64 m_remainingSec = 1500;
  qint64 m_elapsedFocusSec = 0;
};

} // namespace deepstudy
