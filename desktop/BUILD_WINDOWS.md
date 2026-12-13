# Building DeepStudy Desktop on Linux & Windows

DeepStudy Desktop is built with **C++20** and **Qt 6** (`Core`, `Gui`, `Widgets`, `Network`, `Concurrent`, `Multimedia`, `Pdf`, `Charts`, `Svg`), without any camera dependencies or OS-specific headers.

---

## Linux (Void / Ubuntu / Arch)

### Void Linux Prerequisites
```bash
sudo xbps-install -Sy base-devel cmake ninja pkgconf \
  qt6-base-devel qt6-multimedia-devel qt6-pdf-devel qt6-charts-devel qt6-svg-devel \
  tesseract-ocr tesseract-ocr-devel tesseract-ocr-eng leptonica-devel
```

### Build & Run Tests
```bash
cd desktop
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
ctest --test-dir build --output-on-failure
./build/DeepStudy
```

---

## Windows 10 / 11 (Qt 6 + MSVC or MinGW)

### Prerequisites
1. Install **Qt 6.5+** via the Qt Online Installer (select `MSVC 2022 64-bit` or `MinGW 64-bit`, plus additional libraries: **Qt Multimedia**, **Qt PDF**, **Qt Charts**, **Qt SVG**).
2. Install **CMake 3.21+** and **Ninja** (both included in Visual Studio / Qt Creator).
3. *(Optional for in-process C++ OCR)* Install **Tesseract** via `vcpkg install tesseract:x64-windows` **OR** install standard Tesseract for Windows (`C:\Program Files\Tesseract-OCR\tesseract.exe`) — if C++ dev headers aren't present, CMake compiles cleanly anyway and automatically falls back to `tesseract.exe` / DeepStudy server `/api/ai/ocr`.

### Build on Windows (x64 Native Tools Command Prompt)
```bat
cd desktop
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release ^
  -DCMAKE_PREFIX_PATH="C:\Qt\6.8.1\msvc2022_64"
cmake --build build --parallel
ctest --test-dir build --output-on-failure
C:\Qt\6.8.1\msvc2022_64\bin\windeployqt.exe build\DeepStudy.exe
build\DeepStudy.exe
```

If using **vcpkg** for Tesseract:
```bat
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release ^
  -DCMAKE_PREFIX_PATH="C:\Qt\6.8.1\msvc2022_64" ^
  -DCMAKE_TOOLCHAIN_FILE="C:\vcpkg\scripts\buildsystems\vcpkg.cmake"
```
