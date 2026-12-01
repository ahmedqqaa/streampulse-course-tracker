/**
 * StreamPulse MemeFocus Engine
 * Ported & enhanced from MemeFocus: Grace-period warning countdown,
 * Chaos Mode multi-clip quadrants, webcam/tab/AI distraction detection,
 * and dynamic HTML5 Canvas + AI Study Meme Generator.
 */

const MEME_ROAST_TEMPLATES = [
  { top: 'ME: JUST 1 MINUTE BREAK', bottom: 'STUDY TRACKER: BRO IT HAS BEEN 20 MINUTES' },
  { top: 'THE COURSE PROGRESS BAR', bottom: 'WATCHING YOU OPEN ANOTHER TAB AGAIN' },
  { top: 'POV: YOU PROMISED TO LOCK IN', bottom: 'BUT CHOSE SCROLLING OVER KNOWLEDGE' },
  { top: 'YOUR BRAIN CELLS RIGHT NOW:', bottom: '"PLEASE JUST READ ONE MORE PAGE"' },
  { top: 'LOCK IN SOLDIER', bottom: 'THAT EXAM / PROJECT IS NOT FINISHING ITSELF' },
  { top: 'WAIT A SECOND...', bottom: 'THIS DOES NOT LOOK LIKE STUDYING' },
];

const MemeFocusEngine = {
  phase: 'idle', // 'idle' | 'warning' | 'punished'
  warningTimerId: null,
  warningTickId: null,
  warningRemaining: 0,
  lastContext: null,
  lastTriggerTime: 0,

  clips: [],
  customClips: [],
  memeGallery: [],

  // Optional browser webcam gaze/presence detector
  webcamStream: null,
  webcamIntervalId: null,
  webcamAwayStreak: 0,
  webcamFaceDetector: null,
  webcamPrevGrid: null,

  getConfig() {
    if (!state.settings.memeFocus) {
      state.settings.memeFocus = { ...DEFAULT_MEMEFOCUS_SETTINGS };
    }
    return state.settings.memeFocus;
  },

  async init() {
    await this.loadBuiltInClips();
    this.setupTabWatchdog();
    this.syncSettingsUI();
    this.renderClipsLibrary();
    this.renderMemeGallery();
  },

  async loadBuiltInClips() {
    const fallback = [
      { id: 'builtin_subway_surfers_mp4', name: 'subway surfers', fileName: 'subway-surfers.mp4', url: '/memefocus/sample-brainrot-clips/subway-surfers.mp4', kind: 'video' },
      { id: 'builtin_67_original_mp4', name: '67 original', fileName: '67-original.mp4', url: '/memefocus/sample-brainrot-clips/67-original.mp4', kind: 'video' },
      { id: 'builtin_ttt_clip_mp4', name: 'ttt clip', fileName: 'ttt-clip.mp4', url: '/memefocus/sample-brainrot-clips/ttt-clip.mp4', kind: 'video' },
    ];
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/memes`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.clips) && data.clips.length > 0) {
          this.clips = data.clips;
          return;
        }
      }
    } catch (e) {}
    this.clips = fallback;
  },

  getActiveClips() {
    const cfg = this.getConfig();
    const disabled = new Set(cfg.disabledClipIds || []);
    const all = [...this.customClips, ...this.clips];
    const enabled = all.filter((c) => !disabled.has(c.id));
    return enabled.length > 0 ? enabled : all;
  },

  toggleClipEnabled(clipId) {
    const cfg = this.getConfig();
    const disabled = new Set(cfg.disabledClipIds || []);
    if (disabled.has(clipId)) disabled.delete(clipId);
    else disabled.add(clipId);
    cfg.disabledClipIds = Array.from(disabled);
    saveState();
    this.renderClipsLibrary();
  },

  addCustomClips(fileList) {
    if (!fileList || fileList.length === 0) return;
    let added = 0;
    for (const file of fileList) {
      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      const isAudio = file.type.startsWith('audio/');
      if (!isVideo && !isImage && !isAudio) continue;

      const url = URL.createObjectURL(file);
      this.customClips.unshift({
        id: 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        url,
        kind: isVideo ? 'video' : isAudio ? 'audio' : 'image',
        isCustom: true,
      });
      added++;
    }
    if (added > 0) {
      this.renderClipsLibrary();
      showToast(`Added ${added} custom meme clip${added > 1 ? 's' : ''}!`, 'success');
    }
  },

  removeCustomClip(clipId) {
    const idx = this.customClips.findIndex((c) => c.id === clipId);
    if (idx !== -1) {
      try { URL.revokeObjectURL(this.customClips[idx].url); } catch (e) {}
      this.customClips.splice(idx, 1);
      this.renderClipsLibrary();
    }
  },

  // ================= DISTRACTION STATE MACHINE =================

  triggerDistraction(context = {}, forceImmediate = false) {
    const cfg = this.getConfig();
    if (!cfg.enabled && !forceImmediate) return;
    if (!forceImmediate && (this.phase === 'warning' || this.phase === 'punished')) return;

    this.clearTimers();
    this.lastContext = {
      source: context.source || 'Focus Guard',
      reason: context.reason || 'Detected you are not studying',
      topic: context.topic || '',
      subject: context.subject || (getActiveCourse()?.title || 'Your Course'),
      forceChaos: !!context.forceChaos,
      customTop: context.customTop || '',
      customBottom: context.customBottom || '',
      snapshotDataUrl: context.snapshotDataUrl || null,
    };

    const graceSec = forceImmediate && context.skipGrace ? 0 : Math.max(0, Number(cfg.gracePeriodSec ?? 3));
    if (graceSec <= 0) {
      this.enterPunishedPhase();
      return;
    }

    this.phase = 'warning';
    this.warningRemaining = graceSec;
    this.showWarningOverlay(graceSec, this.lastContext);

    if (cfg.soundEnabled) this.playWarningBeep();

    this.warningTickId = setInterval(() => {
      this.warningRemaining = Math.max(0, this.warningRemaining - 0.1);
      const countEl = document.getElementById('memeWarningCountdown');
      if (countEl) countEl.textContent = `${this.warningRemaining.toFixed(1)}s`;
      if (this.warningRemaining <= 0) {
        this.enterPunishedPhase();
      }
    }, 100);
  },

  markFocused() {
    if (this.phase === 'idle') return;
    this.clearTimers();
    this.phase = 'idle';
    this.hideWarningOverlay();
    this.hidePunishOverlay();
    this.updateBadgeUI();
  },

  dismissOverlay() {
    this.markFocused();
    showToast('Locked back in! Keep studying 🔥', 'success');
  },

  clearTimers() {
    if (this.warningTimerId) {
      clearTimeout(this.warningTimerId);
      this.warningTimerId = null;
    }
    if (this.warningTickId) {
      clearInterval(this.warningTickId);
      this.warningTickId = null;
    }
  },

  showWarningOverlay(graceSec, ctx) {
    const el = document.getElementById('memeFocusWarningOverlay');
    if (!el) return;
    const countEl = document.getElementById('memeWarningCountdown');
    const reasonEl = document.getElementById('memeWarningReason');
    if (countEl) countEl.textContent = `${graceSec.toFixed(1)}s`;
    if (reasonEl) reasonEl.textContent = `${ctx.source}: ${ctx.reason}`;
    el.classList.remove('hidden');
    el.classList.add('flex');
    this.updateBadgeUI();
  },

  hideWarningOverlay() {
    const el = document.getElementById('memeFocusWarningOverlay');
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('flex');
  },

  async enterPunishedPhase() {
    this.clearTimers();
    this.hideWarningOverlay();
    this.phase = 'punished';
    this.lastTriggerTime = Date.now();
    this.updateBadgeUI();

    const cfg = this.getConfig();
    const ctx = this.lastContext || { source: 'Focus Guard', reason: 'Slacking detected', subject: getActiveCourse()?.title || 'Study' };
    const useChaos = ctx.forceChaos || cfg.chaosMode;
    const activeClips = this.getActiveClips();

    // Generate context-aware meme image & captions
    const memeObj = this.buildAndRenderMeme(ctx);

    const overlay = document.getElementById('memeFocusPunishOverlay');
    const stage = document.getElementById('memePunishMediaStage');
    const generatedImg = document.getElementById('memePunishGeneratedImg');
    const roastTitle = document.getElementById('memePunishRoastText');
    const modeBadge = document.getElementById('memePunishModeBadge');

    if (!overlay || !stage) return;

    if (roastTitle) roastTitle.textContent = `${memeObj.topText} — ${memeObj.bottomText}`;
    if (modeBadge) {
      modeBadge.textContent = useChaos ? `💥 CHAOS MODE (${Math.min(4, cfg.chaosCount || 3)}x CLIPS)` : '🎭 MEMEFOCUS LOCK-IN';
      modeBadge.className = useChaos
        ? 'px-3 py-1 rounded-full text-xs font-extrabold bg-rose-600 text-white animate-pulse'
        : 'px-3 py-1 rounded-full text-xs font-extrabold bg-amber-500 text-slate-950';
    }
    if (generatedImg) generatedImg.src = memeObj.dataUrl;

    // Clear old media elements
    stage.innerHTML = '';

    if (activeClips.length > 0) {
      const muted = !cfg.soundEnabled;
      if (useChaos) {
        const count = Math.min(4, Math.max(2, cfg.chaosCount || 3));
        stage.className = 'grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full h-full';
        for (let i = 0; i < count; i++) {
          const clip = activeClips[i % activeClips.length];
          const cell = this.createMediaTile(clip, muted && true, i === 0 ? muted : true);
          stage.appendChild(cell);
          // Stagger playback start just like memefocus Chaos Mode
          setTimeout(() => {
            const vid = cell.querySelector('video');
            if (vid) vid.play().catch(() => {});
          }, i * 150);
        }
      } else {
        const clip = activeClips[Math.floor(Math.random() * activeClips.length)];
        stage.className = 'w-full h-full flex items-center justify-center';
        const tile = this.createMediaTile(clip, muted, muted);
        stage.appendChild(tile);
        const vid = tile.querySelector('video');
        if (vid) vid.play().catch(() => {});
      }
    } else {
      stage.innerHTML = '<div class="text-sm text-slate-400 p-8 text-center">No video clips enabled — showing generated meme!</div>';
    }

    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
    refreshIcons();

    // Optionally ask Ollama for an even funnier personalized roast caption & update banner asynchronously
    if (OllamaVisionService.isOllamaAvailable && !ctx.customTop) {
      this.fetchAiRoastCaption(ctx).then((aiCaption) => {
        if (!aiCaption || this.phase !== 'punished') return;
        const updatedMeme = this.buildAndRenderMeme({ ...ctx, customTop: aiCaption.top, customBottom: aiCaption.bottom }, true);
        if (generatedImg) generatedImg.src = updatedMeme.dataUrl;
        if (roastTitle) roastTitle.textContent = `${updatedMeme.topText} — ${updatedMeme.bottomText}`;
      }).catch(() => {});
    }
  },

  createMediaTile(clip, _unused, muted) {
    const wrapper = document.createElement('div');
    wrapper.className = 'relative w-full h-full min-h-[160px] max-h-[340px] rounded-xl overflow-hidden bg-black border-2 border-rose-500/70 shadow-lg flex items-center justify-center';

    if (clip.kind === 'video') {
      const vid = document.createElement('video');
      vid.src = clip.url;
      vid.loop = true;
      vid.autoplay = true;
      vid.playsInline = true;
      vid.muted = !!muted;
      vid.controls = false;
      vid.className = 'w-full h-full object-cover';
      wrapper.appendChild(vid);
    } else if (clip.kind === 'audio') {
      const aud = document.createElement('audio');
      aud.src = clip.url;
      aud.loop = true;
      aud.autoplay = true;
      aud.muted = !!muted;
      wrapper.appendChild(aud);
      const badge = document.createElement('div');
      badge.className = 'text-xs font-mono text-rose-300 p-4 text-center';
      badge.textContent = `🔊 Playing: ${clip.name}`;
      wrapper.appendChild(badge);
    } else {
      const img = document.createElement('img');
      img.src = clip.url;
      img.alt = clip.name;
      img.className = 'w-full h-full object-contain';
      wrapper.appendChild(img);
    }

    const label = document.createElement('div');
    label.className = 'absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/75 text-[10px] font-mono text-rose-300';
    label.textContent = clip.name;
    wrapper.appendChild(label);
    return wrapper;
  },

  hidePunishOverlay() {
    const overlay = document.getElementById('memeFocusPunishOverlay');
    const stage = document.getElementById('memePunishMediaStage');
    if (stage) {
      stage.querySelectorAll('video, audio').forEach((m) => {
        try {
          m.pause();
          m.removeAttribute('src');
          m.load();
        } catch (e) {}
      });
      stage.innerHTML = '';
    }
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
    }
  },

  // ================= MEME GENERATOR (CANVAS + IMPACT CAPTIONS) =================

  pickRoastCaptions(ctx) {
    if (ctx.customTop || ctx.customBottom) {
      return {
        top: (ctx.customTop || 'WHEN YOU ARE NOT STUDYING').toUpperCase(),
        bottom: (ctx.customBottom || 'LOCK IN RIGHT NOW').toUpperCase(),
      };
    }

    const activeCourse = getActiveCourse();
    const meta = activeCourse ? getCourseMeta(activeCourse) : null;
    const courseLabel = (ctx.subject || activeCourse?.title || 'YOUR STUDY').slice(0, 32).toUpperCase();

    if (ctx.topic && ctx.topic !== 'Active Session' && ctx.topic !== 'Ready') {
      const topicUpper = ctx.topic.slice(0, 34).toUpperCase();
      return {
        top: `CAUGHT DOING "${topicUpper}"`,
        bottom: `${courseLabel} IS WAITING AT ${meta ? meta.percent : 0}%`,
      };
    }

    if (activeCourse?.type === COURSE_TYPES.PDF) {
      return {
        top: `${activeCourse.totalPages - (activeCourse.currentPage || 0)} PAGES LEFT IN PDF`,
        bottom: 'AND YOU STOPPED STUDYING?! LOCK IN!',
      };
    }

    const tpl = MEME_ROAST_TEMPLATES[Math.floor(Math.random() * MEME_ROAST_TEMPLATES.length)];
    return { top: tpl.top, bottom: tpl.bottom };
  },

  buildAndRenderMeme(ctx, replaceLatest = false) {
    const { top, bottom } = this.pickRoastCaptions(ctx);
    const dataUrl = this.drawMemeCanvas(top, bottom, ctx);
    const item = {
      id: 'meme_' + Date.now(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      topText: top,
      bottomText: bottom,
      source: ctx.source || 'MemeFocus',
      reason: ctx.reason || '',
      dataUrl,
    };

    if (replaceLatest && this.memeGallery.length > 0) {
      this.memeGallery[0] = item;
    } else {
      this.memeGallery.unshift(item);
      if (this.memeGallery.length > 18) this.memeGallery.pop();
    }
    this.renderMemeGallery();
    return item;
  },

  drawMemeCanvas(topText, bottomText, ctx = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 420;
    const g = canvas.getContext('2d');

    // Dramatic gradient meme backdrop
    const grad = g.createLinearGradient(0, 0, 640, 420);
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.5, '#4c0519');
    grad.addColorStop(1, '#090d16');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 420);

    // Subtle radial alert glow
    const rad = g.createRadialGradient(320, 210, 20, 320, 210, 260);
    rad.addColorStop(0, 'rgba(244, 63, 94, 0.35)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, 640, 420);

    // If we have a captured screen preview canvas and no sensitive info override, draw faded context background
    if (ctx.snapshotDataUrl) {
      try {
        // Sync draw only works cleanly if preloaded, so keep vector emoji/comic centerpiece crisp
      } catch (e) {}
    }

    // Centerpiece comic visual
    g.textAlign = 'center';
    g.font = '88px sans-serif';
    g.fillText('🚨🤡📚', 320, 232);

    g.font = 'bold 16px JetBrains Mono, monospace';
    g.fillStyle = '#fda4af';
    g.fillText((ctx.reason || 'DETECTED NOT STUDYING').slice(0, 56).toUpperCase(), 320, 278);

    // Draw classic Impact meme top & bottom captions with thick black outline
    const drawImpactText = (text, startY, fromBottom = false) => {
      g.font = '900 32px Impact, Arial Black, sans-serif';
      g.lineWidth = 7;
      g.strokeStyle = '#000000';
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';

      const words = String(text || '').split(' ');
      const lines = [];
      let line = '';
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (g.measureText(test).width > 580 && line) {
          lines.push(line);
          line = w;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);

      const lineH = 38;
      lines.forEach((ln, idx) => {
        const y = fromBottom ? startY - (lines.length - 1 - idx) * lineH : startY + idx * lineH;
        g.strokeText(ln, 320, y);
        g.fillText(ln, 320, y);
      });
    };

    drawImpactText(topText, 52, false);
    drawImpactText(bottomText, 388, true);

    return canvas.toDataURL('image/png');
  },

  async fetchAiRoastCaption(ctx) {
    try {
      const payload = {
        model: 'qwen3.5:0.8b',
        think: false,
        stream: false,
        format: {
          type: 'object',
          properties: { top: { type: 'string' }, bottom: { type: 'string' } },
          required: ['top', 'bottom'],
        },
        options: { temperature: 0.7, num_ctx: 1024, num_predict: 80 },
        messages: [
          {
            role: 'system',
            content: 'You write short, funny Impact-style meme captions roasting a student caught procrastinating instead of studying. Return JSON {"top":"...","bottom":"..."} with max 7 words each.',
          },
          {
            role: 'user',
            content: `Student should be studying "${ctx.subject}" but got caught with: "${ctx.topic || ctx.reason}". Make a funny meme caption.`,
          },
        ],
      };
      const raw = await postOllamaChat(payload);
      const parsed = safeParseOllamaJSON(raw?.message?.content || raw?.response || '', null);
      if (parsed?.top && parsed?.bottom) {
        return { top: String(parsed.top).toUpperCase(), bottom: String(parsed.bottom).toUpperCase() };
      }
    } catch (e) {}
    return null;
  },

  // ================= WATCHDOGS (TAB SWITCH & WEBCAM PRESENCE) =================

  setupTabWatchdog() {
    document.addEventListener('visibilitychange', () => {
      const cfg = this.getConfig();
      if (!cfg.enabled || !cfg.triggerOnTabSwitch) return;
      const isStudying = state.timer.isRunning || state.aiMonitor.isRunning;
      if (!isStudying) return;

      if (document.hidden) {
        this.tabHiddenAt = Date.now();
        if (this.tabGraceTimeout) clearTimeout(this.tabGraceTimeout);
        this.tabGraceTimeout = setTimeout(() => {
          if (document.hidden && cfg.enabled && cfg.triggerOnTabSwitch) {
            if (cfg.soundEnabled) this.playWarningBeep();
            this.triggerDistraction({
              source: 'Tab-Switch Watchdog',
              reason: 'Left study tab while focus session is active!',
              skipGrace: true,
            }, true);
          }
        }, Math.max(1000, (cfg.gracePeriodSec || 3) * 1000));
      } else {
        if (this.tabGraceTimeout) {
          clearTimeout(this.tabGraceTimeout);
          this.tabGraceTimeout = null;
        }
      }
    });
  },

  async toggleWebcamTracker() {
    if (this.webcamStream) {
      this.stopWebcamTracker();
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showToast('Webcam access unavailable in this browser/origin (HTTPS required).', 'error');
      return;
    }

    try {
      this.webcamStream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false });
      const video = document.getElementById('memeWebcamVideo');
      if (video) {
        video.srcObject = this.webcamStream;
        await video.play().catch(() => {});
      }

      if ('FaceDetector' in window) {
        try { this.webcamFaceDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }); } catch (e) {}
      }

      this.webcamAwayStreak = 0;
      this.webcamPrevGrid = null;
      this.getConfig().triggerOnWebcamAway = true;
      this.updateWebcamUI(true);

      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      this.webcamIntervalId = setInterval(async () => {
        if (!this.webcamStream || !video || video.videoWidth === 0) return;
        ctx.drawImage(video, 0, 0, 160, 120);

        let isPresent = true;
        if (this.webcamFaceDetector) {
          try {
            const faces = await this.webcamFaceDetector.detect(canvas);
            isPresent = faces && faces.length > 0;
          } catch (e) {
            isPresent = this.estimateCenterPresence(ctx);
          }
        } else {
          isPresent = this.estimateCenterPresence(ctx);
        }

        const statusEl = document.getElementById('memeWebcamStatusText');
        if (isPresent) {
          this.webcamAwayStreak = 0;
          if (statusEl) {
            statusEl.textContent = '👀 Eyes / Presence Detected (Focused)';
            statusEl.className = 'text-xs font-mono text-emerald-300';
          }
          if (this.phase !== 'idle' && this.lastContext?.source === 'Webcam Gaze Tracker') {
            this.markFocused();
          }
        } else {
          this.webcamAwayStreak++;
          if (statusEl) {
            statusEl.textContent = `⚠ Not at screen (${this.webcamAwayStreak}s)`;
            statusEl.className = 'text-xs font-mono text-rose-300';
          }
          if (this.webcamAwayStreak >= 3) {
            this.triggerDistraction({
              source: 'Webcam Gaze Tracker',
              reason: 'You looked away or left your desk!',
            });
          }
        }
      }, 1000);

      showToast('Webcam MemeFocus tracker active!', 'success');
    } catch (err) {
      showToast('Could not start webcam: ' + err.message, 'error');
      this.stopWebcamTracker();
    }
  },

  estimateCenterPresence(ctx) {
    // Checks center face region luminance/variance + skin-chroma presence to detect empty chair / looked away
    const data = ctx.getImageData(40, 20, 80, 80).data;
    let skinPixels = 0;
    let totalLum = 0;
    const count = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      totalLum += (r + g + b) / 3;
      if (r > 65 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 12) {
        skinPixels++;
      }
    }
    const avgLum = totalLum / count;
    if (avgLum < 12) return false; // covered or pitch dark
    return (skinPixels / count) >= 0.04;
  },

  stopWebcamTracker() {
    if (this.webcamIntervalId) {
      clearInterval(this.webcamIntervalId);
      this.webcamIntervalId = null;
    }
    if (this.webcamStream) {
      this.webcamStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
      this.webcamStream = null;
    }
    const video = document.getElementById('memeWebcamVideo');
    if (video) video.srcObject = null;
    this.getConfig().triggerOnWebcamAway = false;
    this.updateWebcamUI(false);
  },

  updateWebcamUI(active) {
    const btn = document.getElementById('btnToggleMemeWebcam');
    const previewWrap = document.getElementById('memeWebcamPreviewWrap');
    const statusEl = document.getElementById('memeWebcamStatusText');
    if (btn) {
      btn.innerHTML = active
        ? '<i data-lucide="camera-off" class="w-4 h-4"></i><span>Stop Webcam Tracker</span>'
        : '<i data-lucide="camera" class="w-4 h-4"></i><span>Enable Webcam Look-Away</span>';
      btn.className = active
        ? 'flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition'
        : 'flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-bold transition';
    }
    previewWrap?.classList.toggle('hidden', !active);
    if (!active && statusEl) {
      statusEl.textContent = 'Webcam Idle';
      statusEl.className = 'text-xs font-mono text-slate-400';
    }
    refreshIcons();
  },

  playWarningBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  },

  // ================= UI RENDERERS & CONTROLS =================

  syncSettingsUI() {
    const cfg = this.getConfig();
    const setChecked = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

    setChecked('memeToggleEnabled', cfg.enabled);
    setChecked('memeToggleChaosMode', cfg.chaosMode);
    setChecked('memeToggleSound', cfg.soundEnabled);
    setChecked('memeToggleAiTrigger', cfg.triggerOnAiDistraction);
    setChecked('memeToggleTabWatchdog', cfg.triggerOnTabSwitch);
    setVal('memeGracePeriodInput', cfg.gracePeriodSec ?? 3);
    setVal('memeChaosCountInput', cfg.chaosCount ?? 3);

    this.updateBadgeUI();
  },

  saveSettingsFromUI() {
    const cfg = this.getConfig();
    const isChecked = (id) => !!document.getElementById(id)?.checked;
    cfg.enabled = isChecked('memeToggleEnabled');
    cfg.chaosMode = isChecked('memeToggleChaosMode');
    cfg.soundEnabled = isChecked('memeToggleSound');
    cfg.triggerOnAiDistraction = isChecked('memeToggleAiTrigger');
    cfg.triggerOnTabSwitch = isChecked('memeToggleTabWatchdog');
    cfg.gracePeriodSec = Math.max(0, Math.min(15, parseFloat(document.getElementById('memeGracePeriodInput')?.value || '3')));
    cfg.chaosCount = Math.max(2, Math.min(4, parseInt(document.getElementById('memeChaosCountInput')?.value || '3', 10)));
    saveState();
    this.updateBadgeUI();
  },

  updateBadgeUI() {
    const cfg = this.getConfig();
    const dot = document.getElementById('navMemeFocusDot');
    if (dot) {
      dot.className = cfg.enabled
        ? (cfg.chaosMode ? 'w-2 h-2 rounded-full bg-rose-400 animate-ping' : 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse')
        : 'w-2 h-2 rounded-full bg-slate-600';
    }
    const hubCheck = document.getElementById('hubMemeFocusQuickToggle');
    if (hubCheck) hubCheck.checked = !!cfg.enabled;
  },

  renderClipsLibrary() {
    const container = document.getElementById('memeClipsLibraryGrid');
    if (!container) return;
    const disabled = new Set(this.getConfig().disabledClipIds || []);
    const all = [...this.customClips, ...this.clips];

    if (all.length === 0) {
      container.innerHTML = '<div class="text-xs text-slate-500 col-span-full py-4 text-center">No clips loaded yet.</div>';
      return;
    }

    container.innerHTML = all.map((c) => {
      const enabled = !disabled.has(c.id);
      return `
        <div class="p-3 rounded-xl bg-slate-900/80 border ${enabled ? 'border-indigo-500/40' : 'border-slate-800 opacity-60'} space-y-2.5">
          <div class="relative h-28 rounded-lg overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
            ${c.kind === 'video'
              ? `<video src="${escapeHtml(c.url)}" muted loop playsinline onmouseover="this.play().catch(()=>{})" onmouseout="this.pause()" class="w-full h-full object-cover"></video>`
              : c.kind === 'image'
              ? `<img src="${escapeHtml(c.url)}" class="w-full h-full object-cover" />`
              : '<i data-lucide="volume-2" class="w-8 h-8 text-cyan-400"></i>'
            }
            <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-slate-200 uppercase">${escapeHtml(c.kind)}</span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-white truncate">${escapeHtml(c.name)}</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="MemeFocusEngine.toggleClipEnabled('${escapeHtml(c.id)}')" class="px-2 py-0.5 rounded text-[10px] font-bold ${enabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'}">
                ${enabled ? 'Active' : 'Muted'}
              </button>
              ${c.isCustom ? `<button type="button" onclick="MemeFocusEngine.removeCustomClip('${escapeHtml(c.id)}')" class="p-1 text-slate-500 hover:text-rose-400"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
    refreshIcons();
  },

  renderMemeGallery() {
    const grid = document.getElementById('memeFocusGalleryGrid');
    const countEl = document.getElementById('memeGalleryCount');
    if (countEl) countEl.textContent = `${this.memeGallery.length} generated`;
    if (!grid) return;

    if (this.memeGallery.length === 0) {
      grid.innerHTML = '<div class="col-span-full text-xs text-slate-500 italic py-6 text-center">No distraction memes generated this session yet — stay locked in or click "Make Meme Now"!</div>';
      return;
    }

    grid.innerHTML = this.memeGallery.map((m) => `
      <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
        <img src="${m.dataUrl}" onclick="window.openLightbox('${m.dataUrl}')" class="w-full rounded-lg cursor-pointer hover:opacity-90 transition border border-slate-700" />
        <div class="flex items-center justify-between text-[10px] text-slate-400 font-mono">
          <span>${escapeHtml(m.timestamp)} • ${escapeHtml(m.source)}</span>
          <a href="${m.dataUrl}" download="memefocus-${m.id}.png" class="text-cyan-400 hover:underline font-bold">Download PNG</a>
        </div>
      </div>
    `).join('');
  },
};

window.MemeFocusEngine = MemeFocusEngine;

window.testMemeFocus = function (chaos = false) {
  MemeFocusEngine.triggerDistraction({
    source: 'MemeFocus Preview',
    reason: chaos ? 'Chaos Mode Drill — LOCK IN NOW!' : 'Caught not studying (Preview)',
    forceChaos: chaos,
  }, true);
};

window.generateCustomMemeFromUI = function () {
  const top = document.getElementById('memeMakerTopInput')?.value.trim() || '';
  const bottom = document.getElementById('memeMakerBottomInput')?.value.trim() || '';
  const meme = MemeFocusEngine.buildAndRenderMeme({
    source: 'Custom Meme Maker',
    reason: 'Manual Lock-In Reminder',
    customTop: top,
    customBottom: bottom,
  });
  const preview = document.getElementById('memeMakerPreviewImg');
  if (preview) {
    preview.src = meme.dataUrl;
    preview.classList.remove('hidden');
  }
  showToast('Meme generated & added to Hall of Shame!', 'success');
};
