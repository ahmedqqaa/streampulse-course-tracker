/**
 * DeepStudy MemeFocus Engine (Captured-Screen Only — No Camera Used)
 * Grace-period warning countdown, Chaos Mode multi-clip quadrants,
 * captured-screen AI distraction & idle detection, and tab-switch watchdog.
 */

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
    const disabled = new Set(this.getConfig().disabledClipIds || []);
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

      this.customClips.unshift({
        id: 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        url: URL.createObjectURL(file),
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

  triggerDistraction(context = {}, forceImmediate = false) {
    const cfg = this.getConfig();
    if (!cfg.enabled && !forceImmediate) return;
    if (!forceImmediate && (this.phase === 'warning' || this.phase === 'punished')) return;

    this.clearTimers();
    this.lastContext = {
      source: context.source || 'Screen Capture Monitor',
      reason: context.reason || 'Detected you are not studying on screen',
      topic: context.topic || '',
      subject: context.subject || (getActiveCourse()?.title || 'Your Course'),
      forceChaos: !!context.forceChaos,
      customTop: context.customTop || '',
      customBottom: context.customBottom || '',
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
      if (this.warningRemaining <= 0) this.enterPunishedPhase();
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
    if (this.warningTimerId) { clearTimeout(this.warningTimerId); this.warningTimerId = null; }
    if (this.warningTickId) { clearInterval(this.warningTickId); this.warningTickId = null; }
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
    const ctx = this.lastContext || { source: 'Screen Monitor', reason: 'Slacking detected', subject: getActiveCourse()?.title || 'Study' };
    const useChaos = ctx.forceChaos || cfg.chaosMode;
    const activeClips = this.getActiveClips();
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

    stage.innerHTML = '';
    if (activeClips.length > 0) {
      const muted = !cfg.soundEnabled;
      if (useChaos) {
        const count = Math.min(4, Math.max(2, cfg.chaosCount || 3));
        stage.className = 'grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full h-full';
        for (let i = 0; i < count; i++) {
          const cell = this.createMediaTile(activeClips[i % activeClips.length], i === 0 ? muted : true);
          stage.appendChild(cell);
          setTimeout(() => { cell.querySelector('video')?.play().catch(() => {}); }, i * 150);
        }
      } else {
        const clip = activeClips[Math.floor(Math.random() * activeClips.length)];
        stage.className = 'w-full h-full flex items-center justify-center';
        const tile = this.createMediaTile(clip, muted);
        stage.appendChild(tile);
        tile.querySelector('video')?.play().catch(() => {});
      }
    } else {
      stage.innerHTML = '<div class="text-sm text-slate-400 p-8 text-center">No video clips enabled — showing generated meme!</div>';
    }

    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
    refreshIcons();

    if (OllamaVisionService.isOllamaAvailable && !ctx.customTop) {
      this.fetchAiRoastCaption(ctx).then((aiCaption) => {
        if (!aiCaption || this.phase !== 'punished') return;
        const updatedMeme = this.buildAndRenderMeme({ ...ctx, customTop: aiCaption.top, customBottom: aiCaption.bottom }, true);
        if (generatedImg) generatedImg.src = updatedMeme.dataUrl;
        if (roastTitle) roastTitle.textContent = `${updatedMeme.topText} — ${updatedMeme.bottomText}`;
      }).catch(() => {});
    }
  },

  createMediaTile(clip, muted) {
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
        try { m.pause(); m.removeAttribute('src'); m.load(); } catch (e) {}
      });
      stage.innerHTML = '';
    }
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
    }
  },

  setupTabWatchdog() {
    document.addEventListener('visibilitychange', () => {
      const cfg = this.getConfig();
      if (!cfg.enabled || !cfg.triggerOnTabSwitch) return;
      if (!state.timer.isRunning && !state.aiMonitor.isRunning) return;

      if (document.hidden) {
        if (this.tabGraceTimeout) clearTimeout(this.tabGraceTimeout);
        this.tabGraceTimeout = setTimeout(() => {
          if (document.hidden && cfg.enabled && cfg.triggerOnTabSwitch) {
            if (cfg.soundEnabled) this.playWarningBeep();
            this.triggerDistraction({
              source: 'Tab-Switch Watchdog',
              reason: 'Left DeepStudy tab while focus timer is active!',
              skipGrace: true,
            }, true);
          }
        }, Math.max(1000, (cfg.gracePeriodSec || 3) * 1000));
      } else if (this.tabGraceTimeout) {
        clearTimeout(this.tabGraceTimeout);
        this.tabGraceTimeout = null;
      }
    });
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

  syncSettingsUI() {
    const cfg = this.getConfig();
    const setChecked = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

    setChecked('memeToggleEnabled', cfg.enabled);
    setChecked('memeToggleChaosMode', cfg.chaosMode);
    setChecked('memeToggleSound', cfg.soundEnabled);
    setChecked('memeToggleAiTrigger', cfg.triggerOnAiDistraction);
    setChecked('memeToggleIdleTrigger', cfg.triggerOnInactive);
    setChecked('memeToggleTabSwitch', cfg.triggerOnTabSwitch);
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
    cfg.triggerOnInactive = isChecked('memeToggleIdleTrigger');
    cfg.triggerOnTabSwitch = isChecked('memeToggleTabSwitch');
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
};

window.MemeFocusEngine = MemeFocusEngine;
