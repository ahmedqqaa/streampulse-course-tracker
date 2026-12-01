# 🚀 StreamPulse — YouTube Course & Daily Study Progress Tracker

A sleek, modern developer dashboard for tracking your study progress across **10+ hour compiled YouTube courses**, calculating your **daily study hours** automatically from screenshot progress deltas, and managing **chapter milestones and completed tasks**.

---

## 🌟 Key Features

1. **🔐 Multi-User Accounts & Isolated Storage**:
   - Register free accounts directly from the top-right profile button.
   - **100% Isolated Data**: Each user's courses, tasks, and daily study hours are stored in their own dedicated JSON file (`data/users/<username>.json`) on disk.
   - **Dual-Layer Auto-Save**: Always saves to your local browser storage (`localStorage`) AND syncs with the disk server — your data is 100% safe even if you reboot, clear caches, or turn off the server!
   - Newly created accounts always start cleanly at 0% progress.

2. **🧠 Local AI Study Companion (`qwen3.5:0.8b`)**:
   - **100% Offline & Private Screen Classifier**: Zero cloud calls. Screen frames are analyzed directly on your CPU via Ollama (`qwen3.5:0.8b`).
   - **4-Core CPU / 8GB RAM Optimization**:
     - Strict **single-request queue lock** ensuring no CPU choking or browser freezing.
     - **32x32 Grayscale Grid change detection**: Skips AI inference when screen change is < 5%, saving CPU cycles while keeping a 60-second heartbeat.
     - **Adaptive Frame Downscaling**: Resizes offscreen canvas to max 1024px with 0.75 JPEG compression.
   - **Visual Activity Classification**:
     - Classifies `FOCUSED_STUDY`, `EDUCATIONAL_VIDEO`, `NOTE_TAKING`, `PROBLEM_SOLVING`, `DISTRACTION`, `BREAK`, or `INACTIVE`.
     - Detects academic subject, specific topic, engagement (`ACTIVE` / `PASSIVE`), and concrete visual evidence.
     - Real-time **Distraction Warning**: Alerts you gently when non-study activity is detected so you can maintain your streak.
   - **Local Proxy & Cross-Origin Configuration**:
     - When using the local Node server (`node server.js`), all requests route through `/api/ai/*` directly to `127.0.0.1:11434`.
     - When accessed directly or across LAN, allow the origin in Ollama:
       ```bash
       OLLAMA_ORIGINS="http://localhost:3000,http://127.0.0.1:3000" ollama serve
       ```
   - **One-Click Auto-Save**: Saves verified learning hours to today's study log and updates course milestone roadmaps.

3. **📸 Screenshot Progress Delta Scanner**:
   - Upload any screenshot from YouTube or **VLC Media Player** (bottom bar).
   - Automatically detects current timestamp (e.g. `04:15:20`).
   - Calculates the exact **delta time** added to today's study hours (e.g. `Previous: 01:45:00` → `Current: 04:15:20` = `+2h 30m` studied today!).
   - **Global Paste (Ctrl+V)**: While watching your course, take a screenshot (`Win+Shift+S` or `PrintScreen`), click on the web page, and press `Ctrl+V` to immediately scan!
   - Built-in multi-region cropping, 3x contrast binarization, local Tesseract OCR, and interactive pinpoint click-to-scan.

3. **⏱️ Daily Study Hours & Analytics**:
   - **Today's Hours Ring**: Real-time comparison against your daily goal (e.g. 2.5 hrs/day).
   - **7-Day Interactive Chart**: Visual bar chart breakdown of your daily study hours.
   - **Daily Streak Tracker**: Keeps track of consecutive study days (`🔥 5 Days Streak`).
   - **Lifetime Stats**: Total hours watched, daily average, and completed tasks count.

4. **🎯 10+ Hour Compiled Course & Task Roadmap**:
   - Tailored specifically for long compilations (e.g. 10-15 hour mega-courses).
   - **Auto-Fetch YouTube Video & Chapters**: Paste any YouTube link (e.g. `https://youtube.com/watch?v=...`) to automatically pull title, total duration, and all chapters!
   - **Auto-Chapter Importer**: Copy and paste timestamps from the video description (e.g. `00:00 Intro`, `01:15 Basics`, `04:30 Core Architecture`) and it automatically creates interactive task milestones!
   - As your course progress moves forward, all tasks up to that timestamp are **automatically checked off as Completed** with celebratory confetti!

5. **🌐 Cross-Device LAN Access (From WSL)**:
   - Access from your phone, laptop, or any PC on your local Wi-Fi.
   - Automatic Windows port forwarding script provided: `allow-lan-access.bat`.

---

## 🚀 How to Run the Website

### Method 1: Dual HTTP & HTTPS Server (Recommended)
Run:
```bash
node server.js
```
The server simultaneously listens on both ports:
- **HTTP (Port 3000)**: `http://localhost:3000` or `http://<your-lan-ip>:3000`
- **HTTPS (Port 3443)**: `https://localhost:3443` or `https://<your-lan-ip>:3443`

> [!IMPORTANT]
> **Screen Capture & AI Study Companion:**
> Modern web browsers (Microsoft Edge, Firefox, Chrome) require a **Secure Context (HTTPS)** to enable `navigator.mediaDevices.getDisplayMedia` when accessed from another device on your local network (e.g., accessing from Windows via `192.168.1.12`).
>
> 1. Open `https://192.168.1.12:3443` in Microsoft Edge or Firefox.
> 2. Accept the self-signed SSL certificate:
>    - **Microsoft Edge:** Click **Advanced** → **Continue to 192.168.1.12 (unsafe)**.
>    - **Firefox:** Click **Advanced...** → **Accept the Risk and Continue**.
> 3. Go to the **AI Companion** tab and click **Start Screen Sharing**!

### Method 2: Direct Browser Launch
You can also open `index.html` directly in any web browser (Chrome, Edge, Firefox, Brave) without any server required!

---

## 📋 Tips for Best Results

- **Taking Screenshots**: Capture the video player controls showing the red progress bar and timestamp (e.g. `03:45:10 / 11:20:00`).
- **YouTube Chapters**: Open the YouTube video description, find the timestamps (e.g. `0:00:00 Intro`), copy them, click **"Paste YouTube Chapters"**, and paste!
- **Gemini Vision (Optional)**: Click **Settings (⚙️)** in the top right to paste a Gemini API Key for instant AI visual parsing.
