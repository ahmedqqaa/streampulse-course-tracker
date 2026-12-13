# DeepStudy — Multi-Modal Study & Focus Suite

**DeepStudy** is a synchronized **Web Dashboard** + **Native C++20 / Qt6 Desktop Application** (Linux & Windows) built for tracking compiled **video courses**, **PDF textbooks/notes**, and **general focus sessions** with offline screen intelligence and **100% camera-free MemeFocus screen accountability**.

---

## Core Capabilities

1. **Native C++20 / Qt6 Desktop App (`desktop/`)**:
   - **Cross-Platform Linux & Windows**: Built with CMake, C++20, and Qt6 (`Widgets`, `Pdf`/`PdfWidgets`, `Charts`, `Multimedia`, `Concurrent`, `Network`, `Svg`). See [desktop/BUILD_WINDOWS.md](desktop/BUILD_WINDOWS.md) for MSVC / MinGW64 + vcpkg Windows builds.
   - **Built-In PDF Reader (`PdfWorkspaceView`)**: Open and read PDFs directly inside DeepStudy with `QPdfDocument` + `QPdfView`, automatic bookmark resumption, synchronized study timer, and one-click session logging.
   - **In-Process Native OCR (`NativeOcrEngine` + `ScreenshotOcrDialog`)**: Extracts page counters and player timestamps via Leptonica/Tesseract with adaptive luminance inversion for dark PDF toolbars.
   - **Native Desktop Screen Capture (`CompanionMonitor`)**: Uses Qt screen grabbing (`QScreen::grabWindow`) + `32x32` motion delta checks + Ollama vision classification (`qwen3.5:0.8b`), 2-frame PDF stability gating, `>5` page jump confirmation, `>=10s` per-page dwell verification, and `--%` until the first AI verification completes.

2. **100% Camera-Free MemeFocus Accountability (`MemeFocusView` / `views/memefocus.html`)**:
   - **No webcam used anywhere**: Triggers strictly from captured-screen AI distraction classification, unchanged static screen inactivity watchdog, or optional window focus-loss lock.
   - Supports warning grace countdown, Chaos Mode multi-clip punishment overlay, built-in + custom clips, Ollama roast caption generation, and Caught Slacking gallery.

3. **Modular Web Dashboard + Node Sync Server (`server.js`)**:
   - Thin server entrypoint [server.js](server.js) backed by modular handlers in [server/](server/): `config.js`, `ocr.js`, `auth.js`, `storage.js`, `youtube.js`, `aiProxy.js`, `memes.js`, `static.js`, and `router.js`.
   - Split HTML views under [views/](views/) assembled cleanly via `<!-- @include views/... -->` in [index.html](index.html), paired with focused JS modules in [js/](js/).
   - Compatible sync between Browser (`localStorage` + `/api/user/state`) and Desktop (`DataStore`) with non-destructive historical merge.

---

## Privacy & Security Hygiene

- All user accounts, study logs, TLS certificates/keys (`*.pem`, `*.key`, `*.crt`), `.env*` secrets, custom meme clips, and CMake build directories are excluded via [.gitignore](.gitignore).
- Never commit API keys (such as optional Gemini Vision keys), local TLS private keys, or files under `data/`.
- Desktop state resolution checks `DEEPSTUDY_USER` or local non-tracked `data/users/*.json` profiles dynamically without hardcoded personal credentials in source code.

---

## Quick Start

### 1. Build & Run Native C++20 / Qt6 Desktop App (Linux)
```bash
cd desktop
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
ctest --test-dir build --output-on-failure
./build/DeepStudy
```
For Windows MSVC / MinGW64 + `windeployqt`, follow [desktop/BUILD_WINDOWS.md](desktop/BUILD_WINDOWS.md).

### 2. Run Node Web & Sync Server
```bash
node server.js
```
- **HTTP:** `http://localhost:3000`
- **HTTPS (for LAN `getDisplayMedia` screen share):** `https://localhost:3443`
- **Local AI (Ollama):**
  ```bash
  OLLAMA_ORIGINS="http://localhost:3000,https://localhost:3443,http://127.0.0.1:3000" ollama serve
  ```
