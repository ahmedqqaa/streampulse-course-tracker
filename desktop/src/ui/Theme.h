#pragma once

#include <QString>

namespace deepstudy {

inline QString deepStudyStyleSheet() {
  return R"(
    QMainWindow, QDialog, QWidget#MainSurface {
      background-color: #070a13;
      color: #f1f5f9;
      font-family: "Inter", "Segoe UI", sans-serif;
    }
    QFrame[card="true"] {
      background-color: #0e1526;
      border: 1px solid #1c2742;
      border-radius: 14px;
    }
    QLabel {
      color: #e2e8f0;
      background: transparent;
    }
    QLabel[muted="true"] {
      color: #94a3b8;
    }
    QLabel[heading="true"] {
      color: #ffffff;
      font-weight: 800;
      font-size: 16px;
    }
    QLineEdit, QTextEdit, QPlainTextEdit, QComboBox, QSpinBox, QDoubleSpinBox {
      background-color: #090e1c;
      color: #f8fafc;
      border: 1px solid #26324d;
      border-radius: 8px;
      padding: 6px 10px;
      selection-background-color: #4f46e5;
    }
    QLineEdit:focus, QTextEdit:focus, QComboBox:focus, QSpinBox:focus, QDoubleSpinBox:focus {
      border: 1px solid #6366f1;
    }
    QPushButton {
      background-color: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 7px 14px;
      font-weight: 600;
    }
    QPushButton:hover {
      background-color: #334155;
      color: #ffffff;
    }
    QPushButton:disabled {
      background-color: #0f172a;
      color: #475569;
      border-color: #1e293b;
    }
    QPushButton[primary="true"] {
      background-color: #4f46e5;
      color: #ffffff;
      border: 1px solid #6366f1;
    }
    QPushButton[primary="true"]:hover {
      background-color: #6366f1;
    }
    QPushButton[accent="cyan"] {
      background-color: #0891b2;
      color: #ffffff;
      border: 1px solid #06b6d4;
    }
    QPushButton[accent="emerald"] {
      background-color: #059669;
      color: #ffffff;
      border: 1px solid #10b981;
    }
    QPushButton[accent="rose"] {
      background-color: #e11d48;
      color: #ffffff;
      border: 1px solid #f43f5e;
    }
    QPushButton[navtab="true"] {
      background-color: transparent;
      border: 1px solid transparent;
      color: #94a3b8;
      padding: 8px 16px;
      border-radius: 10px;
    }
    QPushButton[navtab="true"]:checked {
      background-color: #4f46e5;
      color: #ffffff;
      border: 1px solid #6366f1;
    }
    QProgressBar {
      background-color: #090e1c;
      border: 1px solid #1e293b;
      border-radius: 7px;
      text-align: center;
      color: #f8fafc;
      font-weight: 700;
      min-height: 14px;
    }
    QProgressBar::chunk {
      background: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #4f46e5, stop:1 #06b6d4);
      border-radius: 6px;
    }
    QListWidget, QTableWidget {
      background-color: #090e1c;
      border: 1px solid #1c2742;
      border-radius: 10px;
      color: #e2e8f0;
      outline: none;
    }
    QTabWidget::pane {
      border: 1px solid #1c2742;
      border-radius: 10px;
      background-color: #0e1526;
    }
    QTabBar::tab {
      background-color: #090e1c;
      color: #94a3b8;
      padding: 8px 16px;
      border-top-left-radius: 8px;
      border-top-right-radius: 8px;
      margin-right: 4px;
    }
    QTabBar::tab:selected {
      background-color: #4f46e5;
      color: #ffffff;
      font-weight: 700;
    }
    QCheckBox {
      color: #e2e8f0;
      spacing: 8px;
    }
  )";
}

} // namespace deepstudy
