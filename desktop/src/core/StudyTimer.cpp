#include "core/StudyTimer.h"

namespace deepstudy {

StudyTimer::StudyTimer(QObject* parent) : QObject(parent) {
  m_timer.setInterval(1000);
  connect(&m_timer, &QTimer::timeout, this, &StudyTimer::onSecondElapsed);
}

void StudyTimer::setMode(Mode mode, int focusMinutes, int breakMinutes) {
  m_timer.stop();
  m_running = false;
  m_mode = mode;
  m_phase = Phase::Focus;
  m_focusMin = qMax(1, focusMinutes);
  m_breakMin = qMax(1, breakMinutes);
  m_remainingSec = m_focusMin * 60;
  m_elapsedFocusSec = 0;
  emit stateChanged();
}

void StudyTimer::toggle() {
  if (m_running) {
    m_timer.stop();
    m_running = false;
  } else {
    m_running = true;
    m_timer.start();
  }
  emit stateChanged();
}

void StudyTimer::reset() {
  m_timer.stop();
  m_running = false;
  m_phase = Phase::Focus;
  m_elapsedFocusSec = 0;
  m_remainingSec = m_focusMin * 60;
  emit stateChanged();
}

qint64 StudyTimer::displaySeconds() const {
  return m_mode == Mode::Pomodoro ? m_remainingSec : m_elapsedFocusSec;
}

QString StudyTimer::statusText() const {
  if (!m_running) {
    return m_mode == Mode::Pomodoro
        ? QString("Pomodoro (%1m / %2m) Ready").arg(m_focusMin).arg(m_breakMin)
        : "Stopwatch Ready";
  }
  if (m_mode == Mode::Pomodoro) {
    return m_phase == Phase::Break ? "Break Time — Relax!" : "Pomodoro Focus Active!";
  }
  return "Stopwatch Running";
}

void StudyTimer::onSecondElapsed() {
  if (!m_running) return;

  if (m_mode == Mode::Pomodoro) {
    if (m_phase == Phase::Focus) m_elapsedFocusSec++;
    m_remainingSec = qMax<qint64>(0, m_remainingSec - 1);
    if (m_remainingSec == 0) {
      if (m_phase == Phase::Focus) {
        m_phase = Phase::Break;
        m_remainingSec = m_breakMin * 60;
        emit phaseChanged(QString("Pomodoro Focus Complete! Take a %1-minute break.").arg(m_breakMin));
      } else {
        m_phase = Phase::Focus;
        m_remainingSec = m_focusMin * 60;
        m_timer.stop();
        m_running = false;
        emit phaseChanged("Break over! Ready for next focus block.");
      }
      emit stateChanged();
    }
  } else {
    m_elapsedFocusSec++;
  }

  emit ticked();
}

} // namespace deepstudy
