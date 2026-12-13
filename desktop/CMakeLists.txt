cmake_minimum_required(VERSION 3.21)
project(DeepStudy VERSION 2.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)
set(CMAKE_AUTOUIC ON)

option(DEEPSTUDY_ENABLE_TESTS "Build DeepStudy QtTest suite" ON)

find_package(Qt6 REQUIRED COMPONENTS
  Core
  Gui
  Widgets
  Network
  Concurrent
  Multimedia
  MultimediaWidgets
  Pdf
  PdfWidgets
  Charts
  Svg
  Test
)

# Optional in-process Tesseract + Leptonica (Linux pkg-config or Windows vcpkg)
set(DEEPSTUDY_HAS_TESSERACT 0)
find_package(Tesseract CONFIG QUIET)
if(Tesseract_FOUND)
  set(DEEPSTUDY_HAS_TESSERACT 1)
  set(DEEPSTUDY_OCR_LIBS Tesseract::libtesseract)
else()
  find_package(PkgConfig QUIET)
  if(PkgConfig_FOUND)
    pkg_check_modules(TESSERACT IMPORTED_TARGET tesseract lept)
    if(TESSERACT_FOUND)
      set(DEEPSTUDY_HAS_TESSERACT 1)
      set(DEEPSTUDY_OCR_LIBS PkgConfig::TESSERACT)
    endif()
  endif()
endif()

message(STATUS "DeepStudy CMake: Qt6 ${Qt6_VERSION} | In-process Tesseract: ${DEEPSTUDY_HAS_TESSERACT}")

# Portable Core + AI + Media Library (shared cleanly by GUI executable & QtTest targets)
add_library(deepstudy_engine STATIC
  src/core/AppVersion.h
  src/core/Models.h
  src/core/Models.cpp
  src/core/FormatUtils.h
  src/core/FormatUtils.cpp
  src/core/GamificationEngine.h
  src/core/GamificationEngine.cpp
  src/core/StudyTimer.h
  src/core/StudyTimer.cpp
  src/core/DataStore.h
  src/core/DataStore.cpp
  src/ai/FrameMetrics.h
  src/ai/FrameMetrics.cpp
  src/ai/OcrParser.h
  src/ai/OcrParser.cpp
  src/ai/NativeOcrEngine.h
  src/ai/NativeOcrEngine.cpp
  src/ai/OllamaClient.h
  src/ai/OllamaClient.cpp
  src/ai/YouTubeFetcher.h
  src/ai/YouTubeFetcher.cpp
  src/ai/ScreenCaptureService.h
  src/ai/ScreenCaptureService.cpp
  src/ai/CompanionMonitor.h
  src/ai/CompanionMonitor.cpp
  src/media/MemeGenerator.h
  src/media/MemeGenerator.cpp
)

target_include_directories(deepstudy_engine PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)

target_compile_definitions(deepstudy_engine PUBLIC
  DEEPSTUDY_HAS_TESSERACT=${DEEPSTUDY_HAS_TESSERACT}
  DEEPSTUDY_REPO_ROOT="${CMAKE_CURRENT_SOURCE_DIR}/.."
)

target_link_libraries(deepstudy_engine PUBLIC
  Qt6::Core
  Qt6::Gui
  Qt6::Widgets
  Qt6::Network
  Qt6::Concurrent
  Qt6::Multimedia
  ${DEEPSTUDY_OCR_LIBS}
)

if(MSVC)
  target_compile_options(deepstudy_engine PRIVATE /W4 /utf-8)
else()
  target_compile_options(deepstudy_engine PRIVATE -Wall -Wextra -Wpedantic)
endif()

# GUI Application
add_executable(DeepStudy
  src/main.cpp
  src/media/MemeOverlayDialog.h
  src/media/MemeOverlayDialog.cpp
  src/ui/Theme.h
  src/ui/CourseDialog.h
  src/ui/CourseDialog.cpp
  src/ui/OutlineImportDialog.h
  src/ui/OutlineImportDialog.cpp
  src/ui/PageProgressDialog.h
  src/ui/PageProgressDialog.cpp
  src/ui/QuickLogDialog.h
  src/ui/QuickLogDialog.cpp
  src/ui/ScreenshotOcrDialog.h
  src/ui/ScreenshotOcrDialog.cpp
  src/ui/AuthDialog.h
  src/ui/AuthDialog.cpp
  src/ui/SettingsDialog.h
  src/ui/SettingsDialog.cpp
  src/ui/RoadmapView.h
  src/ui/RoadmapView.cpp
  src/ui/PdfWorkspaceView.h
  src/ui/PdfWorkspaceView.cpp
  src/ui/CompanionHubView.h
  src/ui/CompanionHubView.cpp
  src/ui/MemeFocusView.h
  src/ui/MemeFocusView.cpp
  src/ui/MainWindow.h
  src/ui/MainWindow.cpp
  resources/app.qrc
)

set_target_properties(DeepStudy PROPERTIES
  WIN32_EXECUTABLE TRUE
  OUTPUT_NAME "DeepStudy"
)

target_link_libraries(DeepStudy PRIVATE
  deepstudy_engine
  Qt6::MultimediaWidgets
  Qt6::Pdf
  Qt6::PdfWidgets
  Qt6::Charts
  Qt6::Svg
)

if(MSVC)
  target_compile_options(DeepStudy PRIVATE /W4 /utf-8)
else()
  target_compile_options(DeepStudy PRIVATE -Wall -Wextra -Wpedantic)
endif()

# Automated QtTest Suite
if(DEEPSTUDY_ENABLE_TESTS)
  enable_testing()

  add_executable(test_ocr_parser tests/TestOcrParser.cpp)
  target_link_libraries(test_ocr_parser PRIVATE deepstudy_engine Qt6::Test)
  add_test(NAME DeepStudy_OcrParser COMMAND test_ocr_parser)

  add_executable(test_companion_monitor tests/TestCompanionMonitor.cpp)
  target_link_libraries(test_companion_monitor PRIVATE deepstudy_engine Qt6::Test)
  add_test(NAME DeepStudy_CompanionMonitor COMMAND test_companion_monitor)

  add_executable(test_models_store tests/TestModelsAndStore.cpp)
  target_link_libraries(test_models_store PRIVATE deepstudy_engine Qt6::Test)
  add_test(NAME DeepStudy_ModelsAndStore COMMAND test_models_store)
endif()
