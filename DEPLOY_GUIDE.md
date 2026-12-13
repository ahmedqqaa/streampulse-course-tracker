# DeepStudy Server & Desktop Deployment Guide

Deploy the **DeepStudy** Node sync server (`server.js`) and/or build portable **Linux / Windows** desktop binaries (`desktop/`) with zero third-party web framework overhead.

---

## 1. Web & Sync Server Layout

The Node server reads static fragments, meme clips, and runtime user JSON progress from the repository root:

- `server.js` + `server/*.js` (modular HTTP/HTTPS server, auth, OCR proxy, YouTube metadata, AI Ollama proxy, non-destructive user merge)
- `index.html` + `views/*.html` + `js/*.js` + `styles.css`
- `memes/` (optional video/image/audio clips served via `/api/memes`)
- `data/users/<username>.json` (local-only persistent course & daily study logs, excluded from git)

---

## 2. Docker Deployment

```bash
docker compose up -d --build
```
The bundled `Dockerfile` copies `server.js`, `server/`, `views/`, `js/`, `memes/`, `package.json`, `index.html`, and `styles.css`, exposing HTTP port `3000`. Mount `data/` as a persistent volume and never bake credentials or TLS private keys into container images.

---

## 3. Keep Running 24/7 with systemd or PM2 (Linux)

```bash
sudo cp deepstudy.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now deepstudy
sudo systemctl status deepstudy
```

Or using `deploy.sh` / PM2:
```bash
./deploy.sh
```

---

## 4. Native C++20 / Qt6 Desktop App (Linux & Windows)

- **Linux:** Configure and build inside `desktop/` (`cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build build -j`).
- **Windows:** Follow [desktop/BUILD_WINDOWS.md](desktop/BUILD_WINDOWS.md) using MSVC or MinGW64 + Qt6 + optional vcpkg Tesseract (`Tesseract::libtesseract`) + `windeployqt`.
- Point `Settings -> Sync Server URL` to `http://<your-server-host>:3000` and sign in via `Account / Sync` to synchronize progress seamlessly between Desktop and Web.
