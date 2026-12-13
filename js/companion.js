/**
 * StreamPulse AI Study Companion & Real-Time Screen Observation Engine
 */

window.handleHubStartScreenClick = function () {
  if (state.aiMonitor.isRunning) {
    window.finishCompanionSession();
  } else {
    window.startCompanionScreenSession();
  }
};

window.startCompanionScreenSession = async function () {
  document.getElementById('hubScreenCaptureAlert')?.classList.add('hidden');

  if (window.isSecureContext === false) {
    handleScreenCaptureException({
      name: 'SecurityError',
      message: `Screen capture is disallowed on insecure origins (${window.location.origin}). Browsers require HTTPS or localhost.`,
    });
    return;
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    const isFramed = window.self !== window.top;
    handleScreenCaptureException({
      name: 'NotSupportedError',
      message: isFramed
        ? 'Screen Capture API is blocked by an iframe permissions policy. Open StreamPulse in a new tab.'
        : 'navigator.mediaDevices.getDisplayMedia is not supported in this browser.',
    });
    return;
  }

  const intervalSelect = document.getElementById('hubIntervalSelect') || document.getElementById('aiMonitorIntervalSelect');
  const resolutionSelect = document.getElementById('hubResolutionSelect') || document.getElementById('aiMonitorResolutionSelect');
  const sensitivitySelect = document.getElementById('hubSensitivitySelect') || document.getElementById('aiMonitorSensitivitySelect');
  const optInCheckbox = document.getElementById('hubOptInThumbnails') || document.getElementById('aiOptInThumbnails');
  const hubCourseSel = document.getElementById('hubTargetCourseSelect');

  if (hubCourseSel && hubCourseSel.value) {
    state.aiMonitor.targetCourseId = hubCourseSel.value;
    state.activeCourseId = hubCourseSel.value;
  } else {
    state.aiMonitor.targetCourseId = state.activeCourseId || state.courses[0]?.id;
  }

  state.aiMonitor.intervalSeconds = parseInt(intervalSelect?.value || '12', 10);
  state.aiMonitor.maxResolution = parseInt(resolutionSelect?.value || '1024', 10);
  state.aiMonitor.sensitivityThreshold = parseFloat(sensitivitySelect?.value || '0.05');
  state.aiMonitor.optInThumbnails = !!optInCheckbox?.checked;

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  } catch (err) {
    handleScreenCaptureException(err);
    return;
  }

  const videoTracks = stream.getVideoTracks();
  if (!videoTracks || videoTracks.length === 0) {
    handleScreenCaptureException({ name: 'NotFoundError', message: 'No video tracks returned by display media stream.' });
    return;
  }

  const track = videoTracks[0];
  let video = document.getElementById('companionCaptureVideo');
  if (!video) {
    video = document.createElement('video');
    video.id = 'companionCaptureVideo';
    video.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-9999;';
    document.body.appendChild(video);
  }
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try { await video.play(); } catch (e) {}

  const modalVideo = document.getElementById('aiMonitorVideo');
  if (modalVideo) {
    modalVideo.srcObject = stream;
    modalVideo.play().catch(() => {});
  }

  if (video.videoWidth === 0) {
    await new Promise((resolve) => {
      let resolved = false;
      const onReady = () => {
        if (!resolved) {
          resolved = true;
          video.removeEventListener('loadedmetadata', onReady);
          video.removeEventListener('canplay', onReady);
          video.removeEventListener('playing', onReady);
          resolve();
        }
      };
      video.addEventListener('loadedmetadata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('playing', onReady);
      setTimeout(onReady, 600);
    });
  }

  let canvas = document.getElementById('companionCaptureCanvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'companionCaptureCanvas';
    canvas.style.display = 'none';
    document.body.appendChild(canvas);
  }
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  canvas.width = Math.min(vw, 320);
  canvas.height = Math.round((canvas.width * vh) / vw);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

  state.aiMonitor.stream = stream;
  state.aiMonitor.isRunning = true;
  state.aiMonitor.isPaused = false;
  state.aiMonitor.startTime = Date.now();
  state.aiMonitor.lastAiInferenceTime = 0;
  state.aiMonitor.isAiRequestInFlight = false;
  state.aiMonitor.totalElapsedSec = 0;
  state.aiMonitor.focusedSec = 0;
  state.aiMonitor.idleSec = 0;
  state.aiMonitor.distractionSec = 0;
  state.aiMonitor.unknownSec = 0;
  state.aiMonitor.lastScreenMovementAt = Date.now();
  state.aiMonitor.sampleCount = 0;
  state.aiMonitor.aiInferenceCount = 0;
  state.aiMonitor.skippedCount = 0;
  state.aiMonitor.staticFrameCount = 0;
  state.aiMonitor.prev32Grid = null;
  state.aiMonitor.pendingPdfPage = null;
  state.aiMonitor.pdfPageHistory = [];
  state.aiMonitor.pendingJumpPage = null;
  state.aiMonitor.latestDetectedPage = null;
  state.aiMonitor.verifiedPagesSet = new Set();
  const activeStartCourse = state.courses.find((c) => c.id === state.aiMonitor.targetCourseId) || getActiveCourse();
  state.aiMonitor.sessionInitialPage = activeStartCourse?.currentPage || 0;
  state.aiMonitor.currentPageDwell = (activeStartCourse?.type === COURSE_TYPES.PDF && activeStartCourse.currentPage > 0)
    ? { page: activeStartCourse.currentPage, verifiedSec: 0 }
    : null;
  document.getElementById('hubLiveDetectedPagePill')?.classList.add('hidden');
  document.getElementById('hubConfirmJumpPill')?.classList.add('hidden');
  const pagesReadPill = document.getElementById('hubLivePagesReadPill');
  if (pagesReadPill) {
    pagesReadPill.textContent = '✓ +0 pages done';
    pagesReadPill.classList.toggle('hidden', activeStartCourse?.type !== COURSE_TYPES.PDF);
  }
  state.aiMonitor.detectedTopics = new Set();
  state.aiMonitor.detectedSubjects = new Set();
  state.aiMonitor.activityBreakdown = {
    FOCUSED_STUDY: 0, READING: 0, EDUCATIONAL_VIDEO: 0, NOTE_TAKING: 0,
    PROBLEM_SOLVING: 0, DISTRACTION: 0, BREAK: 0, INACTIVE: 0, UNKNOWN: 0,
  };
  state.aiMonitor.lastResult = null;
  state.aiMonitor.recentObservations = [];

  state.studyCompanion.currentSession = {
    id: 'sess_' + Date.now(),
    isActive: true,
    isPaused: false,
    startTime: Date.now(),
    endTime: null,
    totalDurationSec: 0,
    focusedSec: 0,
    educationalVideoSec: 0,
    problemSolvingSec: 0,
    noteTakingSec: 0,
    readingSec: 0,
    distractionSec: 0,
    breakSec: 0,
    unknownSec: 0,
    subjects: [],
    topics: [],
    interruptions: 0,
    contextSwitches: 0,
    timeline: [],
  };
  cacheStateLocally();

  if (typeof updateCourseProgressBars === 'function') updateCourseProgressBars();
  setCompanionCaptureControlsUI(true);

  track.addEventListener('ended', () => {
    if (state.aiMonitor.isRunning) {
      showToast('Screen sharing ended.', 'info');
      window.finishCompanionSession();
    }
  });

  if (state.aiMonitor.clockTimerId) clearInterval(state.aiMonitor.clockTimerId);
  state.aiMonitor.lastTickTime = Date.now();
  state.aiMonitor.clockTimerId = setInterval(() => {
    if (!state.aiMonitor.isRunning || state.aiMonitor.isPaused) {
      state.aiMonitor.lastTickTime = Date.now();
      return;
    }

    const now = Date.now();
    const deltaSec = Math.max(1, Math.min(30, Math.round((now - (state.aiMonitor.lastTickTime || now)) / 1000)));
    state.aiMonitor.lastTickTime = now;
    state.aiMonitor.totalElapsedSec += deltaSec;

    const cur = state.studyCompanion.currentSession;
    if (cur) cur.totalDurationSec += deltaSec;

    const currentResult = state.aiMonitor.lastResult;
    const currentActivity = currentResult?.activity_type;
    const isStudy = currentResult?.is_study_related === true;
    const webcamActive = typeof MemeFocusEngine !== 'undefined' && !!MemeFocusEngine.webcamStream;
    const webcamAway = webcamActive && (MemeFocusEngine.webcamAwayStreak || 0) >= 3;
    const idleTimeoutMs = 120000;
    const isStaticIdle = !webcamActive && currentResult && isStudy && (now - (state.aiMonitor.lastScreenMovementAt || now)) >= idleTimeoutMs;

    if (isStaticIdle && currentActivity !== 'INACTIVE') {
      currentResult.activity_type = 'INACTIVE';
      currentResult.is_study_related = false;
      currentResult.reason = 'No screen activity detected for 2m — Idle';
      updateAiLiveClassificationUI(currentResult);
    }

    const effActivity = state.aiMonitor.lastResult?.activity_type;
    const effIsStudy = state.aiMonitor.lastResult?.is_study_related === true;

    if (effActivity) {
      state.aiMonitor.activityBreakdown[effActivity] = (state.aiMonitor.activityBreakdown[effActivity] || 0) + deltaSec;
    }

    if (!state.aiMonitor.lastResult || effActivity === 'UNKNOWN') {
      state.aiMonitor.unknownSec = (state.aiMonitor.unknownSec || 0) + deltaSec;
      if (cur) cur.unknownSec = (cur.unknownSec || 0) + deltaSec;
    } else if (effActivity === 'DISTRACTION' || !effIsStudy) {
      if (effActivity === 'BREAK' || effActivity === 'INACTIVE') {
        state.aiMonitor.idleSec += deltaSec;
        if (cur) {
          if (effActivity === 'BREAK') cur.breakSec = (cur.breakSec || 0) + deltaSec;
          else cur.unknownSec = (cur.unknownSec || 0) + deltaSec;
        }
      } else {
        state.aiMonitor.distractionSec += deltaSec;
        state.aiMonitor.idleSec += deltaSec;
        if (cur) cur.distractionSec += deltaSec;
      }
    } else if (webcamAway) {
      state.aiMonitor.idleSec += deltaSec;
      if (cur) cur.unknownSec = (cur.unknownSec || 0) + deltaSec;
    } else {
      state.aiMonitor.focusedSec += deltaSec;
      if (cur) {
        cur.focusedSec += deltaSec;
        if (effActivity === 'EDUCATIONAL_VIDEO') cur.educationalVideoSec = (cur.educationalVideoSec || 0) + deltaSec;
        else if (effActivity === 'PROBLEM_SOLVING') cur.problemSolvingSec = (cur.problemSolvingSec || 0) + deltaSec;
        else if (effActivity === 'NOTE_TAKING') cur.noteTakingSec = (cur.noteTakingSec || 0) + deltaSec;
        else if (effActivity === 'READING') cur.readingSec = (cur.readingSec || 0) + deltaSec;
      }

      // Accumulate verified reading dwell time on current PDF page (>= 10s required to count as "page done")
      const activeTarget = state.courses.find((c) => c.id === state.aiMonitor.targetCourseId) || getActiveCourse();
      if (activeTarget?.type === COURSE_TYPES.PDF && state.aiMonitor.currentPageDwell?.page >= 1) {
        state.aiMonitor.currentPageDwell.verifiedSec += deltaSec;
        if (state.aiMonitor.currentPageDwell.verifiedSec >= 10) {
          if (!state.aiMonitor.verifiedPagesSet) state.aiMonitor.verifiedPagesSet = new Set();
          const prevCount = state.aiMonitor.verifiedPagesSet.size;
          state.aiMonitor.verifiedPagesSet.add(state.aiMonitor.currentPageDwell.page);
          if (state.aiMonitor.verifiedPagesSet.size !== prevCount) {
            const pagesPill = document.getElementById('hubLivePagesReadPill');
            if (pagesPill) {
              const n = state.aiMonitor.verifiedPagesSet.size;
              pagesPill.textContent = `✓ +${n} page${n !== 1 ? 's' : ''} done`;
            }
          }
        }
      }
    }

    const curTopic = state.aiMonitor.lastResult?.topic;
    if (curTopic && curTopic !== 'Ready' && curTopic !== 'Active Session' && curTopic !== 'Unverified') {
      const topicKey = curTopic.toLowerCase().trim();
      if (state.studyCompanion.topics[topicKey]) {
        state.studyCompanion.topics[topicKey].studySeconds = (state.studyCompanion.topics[topicKey].studySeconds || 0) + deltaSec;
      }
    }

    if (state.aiMonitor.focusedSec > 0 && Math.floor(state.aiMonitor.focusedSec / 300) > Math.floor((state.aiMonitor.focusedSec - deltaSec) / 300)) {
      awardCompanionXp(10, '5 Minutes of Deep Study Focus');
    }

    const isFocusedTick = !!state.aiMonitor.lastResult && effIsStudy && !webcamAway && effActivity !== 'DISTRACTION' && effActivity !== 'BREAK' && effActivity !== 'INACTIVE' && effActivity !== 'UNKNOWN';
    if (isFocusedTick && typeof updateCourseProgressBars === 'function') {
      updateCourseProgressBars();
    }

    if (state.aiMonitor.totalElapsedSec > 0 && Math.floor(state.aiMonitor.totalElapsedSec / 15) > Math.floor((state.aiMonitor.totalElapsedSec - deltaSec) / 15)) {
      saveState();
    }

    updateCompanionLiveMetricsDisplay();
  }, 1000);

  if (state.aiMonitor.sampleTimerId) clearInterval(state.aiMonitor.sampleTimerId);
  state.aiMonitor.sampleTimerId = setInterval(() => {
    if (state.aiMonitor.isRunning && !state.aiMonitor.isPaused) {
      sampleCompanionScreenFrame(false);
    }
  }, state.aiMonitor.intervalSeconds * 1000);

  setTimeout(() => sampleCompanionScreenFrame(true), 400);
  refreshIcons();
  showToast('Screen sharing active! Ollama qwen3.5:0.8b is monitoring your study.', 'success');
};

function setCompanionCaptureControlsUI(active) {
  const streamBadge = document.getElementById('hubStreamStatusBadge');
  const streamDot = document.getElementById('hubStreamStatusDot');
  const streamText = document.getElementById('hubStreamStatusText');
  const btnStart = document.getElementById('btnHubStartScreen');
  const btnStartText = document.getElementById('hubStartScreenText');
  const btnStartIcon = document.getElementById('hubStartScreenIcon');
  const btnPause = document.getElementById('btnHubTogglePause');
  const btnCheck = document.getElementById('btnHubCheckNow');
  const btnFinish = document.getElementById('btnHubFinishSession');

  if (active) {
    if (streamBadge) streamBadge.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-mono';
    if (streamDot) streamDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse';
    if (streamText) streamText.textContent = 'Screen Active (Monitoring)';
    if (btnStart) {
      btnStart.disabled = false;
      btnStart.classList.remove('from-violet-600', 'via-indigo-600', 'to-cyan-500', 'hover:from-violet-500', 'hover:to-cyan-400');
      btnStart.classList.add('bg-rose-600', 'hover:bg-rose-500');
      if (btnStartText) btnStartText.textContent = 'Stop Sharing';
      if (btnStartIcon) btnStartIcon.setAttribute('data-lucide', 'square');
    }
  } else {
    if (streamBadge) streamBadge.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 font-mono';
    if (streamDot) streamDot.className = 'w-2.5 h-2.5 rounded-full bg-slate-600';
    if (streamText) streamText.textContent = 'Screen Inactive';
    if (btnStart) {
      btnStart.disabled = false;
      btnStart.classList.remove('bg-rose-600', 'hover:bg-rose-500', 'opacity-50', 'cursor-not-allowed');
      btnStart.classList.add('bg-gradient-to-r', 'from-violet-600', 'via-indigo-600', 'to-cyan-500', 'hover:from-violet-500', 'hover:to-cyan-400');
      if (btnStartText) btnStartText.textContent = 'Start Screen Sharing';
      if (btnStartIcon) btnStartIcon.setAttribute('data-lucide', 'video');
    }
  }

  if (btnPause) btnPause.disabled = !active;
  if (btnCheck) btnCheck.disabled = !active;
  if (btnFinish) btnFinish.disabled = !active;
}

function handleScreenCaptureException(err) {
  console.error('[ScreenCapture] Exception:', err);
  const isFramed = window.self !== window.top;
  const errName = err.name || 'Error';
  const errMsg = err.message || '';
  const messages = {
    NotAllowedError: [
      'Permission Denied (NotAllowedError)',
      isFramed
        ? 'Screen sharing was blocked inside iframe. Open StreamPulse directly in a new tab.'
        : 'Screen selection dialog was cancelled or permission rejected.',
    ],
    AbortError: ['Capture Aborted (AbortError)', 'The screen selection process was aborted.'],
    NotReadableError: ['Screen Source Not Readable', 'OS failed to capture the screen. Close conflicting capture apps.'],
    InvalidStateError: ['Invalid Capture State', 'Try clicking Start Sharing again.'],
    NotFoundError: ['No Capture Source Found', 'No screen, window, or tab available to capture.'],
    TypeError: ['Invalid Constraints', `Browser rejected media constraints: ${errMsg}`],
    SecurityError: ['HTTPS Connection Required', 'Modern browsers require HTTPS (port 3443) or localhost for screen capture.'],
  };

  const [title, detail] = messages[errName] || [`${errName}: Screen Capture Error`, errMsg || 'Unexpected screen capture error.'];
  showScreenCaptureErrorUI(errName, title, detail, errMsg);
}

function showScreenCaptureErrorUI(errName, title, detail, rawMsg) {
  const alertBox = document.getElementById('hubScreenCaptureAlert');
  const titleEl = document.getElementById('hubScreenCaptureAlertTitle');
  const detailEl = document.getElementById('hubScreenCaptureAlertDetail');
  const rawEl = document.getElementById('hubScreenCaptureAlertRaw');
  const btnNewTab = document.getElementById('btnOpenNewWindowCapture');

  if (alertBox) {
    alertBox.classList.remove('hidden');
    if (titleEl) titleEl.textContent = title;
    if (detailEl) detailEl.textContent = detail;
    if (rawEl) rawEl.textContent = rawMsg ? `Detail: [${errName}] ${rawMsg}` : `[${errName}]`;

    if (btnNewTab) {
      if (errName === 'SecurityError' || window.isSecureContext === false) {
        btnNewTab.href = `https://${window.location.hostname}:3443${window.location.pathname}${window.location.search}${window.location.hash}`;
        btnNewTab.target = '_self';
        btnNewTab.className = 'px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shrink-0';
        btnNewTab.innerHTML = '<i data-lucide="shield-check" class="w-3.5 h-3.5"></i><span>Switch to HTTPS (Port 3443)</span>';
        btnNewTab.classList.remove('hidden');
      } else {
        btnNewTab.classList.add('hidden');
      }
    }
    refreshIcons();
  }
  showToast(`${title}: ${detail}`, 'error', 5500);
}

async function sampleCompanionScreenFrame(isImmediate = false) {
  const video = document.getElementById('companionCaptureVideo') || document.getElementById('aiMonitorVideo');
  const canvas = document.getElementById('companionCaptureCanvas') || document.getElementById('aiMonitorCanvas');
  const hubPreviewCanvas = document.getElementById('hubPreviewCanvas');
  const modalPreviewCanvas = document.getElementById('aiMonitorPreviewCanvas');

  if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) return;
  if (!state.aiMonitor.isRunning || state.aiMonitor.isPaused) return;

  if (state.aiMonitor.isAiRequestInFlight) {
    const hubLock = document.getElementById('hubAiLockBadge');
    const modalLock = document.getElementById('aiLiveLockBadge');
    if (hubLock) hubLock.textContent = 'Ollama Busy (Locked)';
    if (modalLock) modalLock.textContent = 'Ollama Busy (Locked)';
    return;
  }

  const { targetW, targetH } = getDownscaledDimensions(video.videoWidth, video.videoHeight, state.aiMonitor.maxResolution || 1024);
  canvas.width = targetW;
  canvas.height = targetH;
  canvas.getContext('2d').drawImage(video, 0, 0, targetW, targetH);

  [hubPreviewCanvas, modalPreviewCanvas].forEach((c) => {
    if (!c) return;
    c.width = 360;
    c.height = Math.round((360 * targetH) / targetW);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  });

  state.aiMonitor.sampleCount++;

  const currentGrid = compute32x32GrayscaleGrid(canvas);
  const prevGrid = state.aiMonitor.prev32Grid;
  const threshold = state.aiMonitor.sensitivityThreshold || 0.05;
  const heartbeatMs = (state.aiMonitor.heartbeatSeconds || 60) * 1000;
  const timeSinceAi = Date.now() - state.aiMonitor.lastAiInferenceTime;

  let shouldRunInference = isImmediate || prevGrid === null;
  let diffRatio = 1.0;

  if (!shouldRunInference && currentGrid && prevGrid) {
    diffRatio = calculateGridDifference(currentGrid, prevGrid);
    if (diffRatio >= 0.004) {
      state.aiMonitor.lastScreenMovementAt = Date.now();
    }
    shouldRunInference = diffRatio >= threshold || timeSinceAi >= heartbeatMs;
  } else if (shouldRunInference) {
    state.aiMonitor.lastScreenMovementAt = Date.now();
  }

  const targetCourse = state.courses.find((c) => c.id === state.aiMonitor?.targetCourseId) || getActiveCourse();

  if (!shouldRunInference && !isImmediate) {
    state.aiMonitor.skippedCount++;
    state.aiMonitor.staticFrameCount = (state.aiMonitor.staticFrameCount || 0) + 1;
    const pct = Math.round(diffRatio * 100);

    // Even a small page scroll/turn (>=0.8%) in a PDF viewer triggers fast ~60ms PDF page OCR!
    if (targetCourse?.type === COURSE_TYPES.PDF && diffRatio >= 0.008) {
      state.aiMonitor.prev32Grid = currentGrid;
      checkMonitorScreenForPdfProgress(canvas, state.aiMonitor.lastResult);
    }

    // Only mark static frames paused if watching an educational video (NOT when reading a static PDF page!)
    if (state.aiMonitor.staticFrameCount >= 3 && state.aiMonitor.lastResult?.activity_type === 'EDUCATIONAL_VIDEO') {
      state.aiMonitor.lastResult.activity_type = 'INACTIVE';
      state.aiMonitor.lastResult.reason = 'Screen static / Video playback paused';
      updateAiLiveClassificationUI(state.aiMonitor.lastResult);
    }

    const hubLock = document.getElementById('hubAiLockBadge');
    const modalLock = document.getElementById('aiLiveLockBadge');
    if (hubLock) hubLock.textContent = `Unchanged (${pct}% diff - Skipped)`;
    if (modalLock) modalLock.textContent = `Unchanged (${pct}% diff - Skipped)`;
    return;
  }

  state.aiMonitor.staticFrameCount = 0;
  state.aiMonitor.isAiRequestInFlight = true;
  state.aiMonitor.prev32Grid = currentGrid;
  state.aiMonitor.lastAiInferenceTime = Date.now();
  state.aiMonitor.aiInferenceCount++;

  const hubLock = document.getElementById('hubAiLockBadge');
  const modalLock = document.getElementById('aiLiveLockBadge');
  if (hubLock) {
    hubLock.textContent = 'Ollama Analyzing...';
    hubLock.className = 'px-2.5 py-1.5 rounded-xl bg-violet-900/60 border border-violet-500/40 text-[11px] font-mono text-violet-300 animate-pulse';
  }
  if (modalLock) {
    modalLock.textContent = 'Ollama Analyzing...';
    modalLock.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-violet-900/60 text-violet-300 border border-violet-500/40 animate-pulse';
  }

  const rawBase64 = canvas.toDataURL('image/jpeg', 0.75).replace(/^data:image\/jpeg;base64,/, '');

  try {
    const classification = await OllamaVisionService.classifyScreenFrame(rawBase64, targetCourse);
    state.aiMonitor.lastResult = classification;

    if (classification.subject) state.aiMonitor.detectedSubjects.add(classification.subject);
    if (classification.topic) state.aiMonitor.detectedTopics.add(classification.topic);

    const cur = state.studyCompanion.currentSession;
    if (cur) {
      if (classification.subject && !cur.subjects.includes(classification.subject)) cur.subjects.push(classification.subject);
      if (classification.topic && !cur.topics.includes(classification.topic)) cur.topics.push(classification.topic);

      cur.timeline.unshift({
        id: 'act_' + Date.now(),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        activity_type: classification.activity_type,
        subject: classification.subject,
        topic: classification.topic,
        is_study_related: classification.is_study_related,
        engagement: classification.engagement,
        confidence: classification.confidence,
        evidence: classification.evidence || [],
        reason: classification.reason || '',
      });
      if (cur.timeline.length > 50) cur.timeline.pop();
    }

    if (classification.is_study_related && classification.topic && classification.topic !== 'Ready' && classification.topic !== 'Active Session') {
      const topicKey = classification.topic.toLowerCase().trim();
      if (!state.studyCompanion.topics[topicKey]) {
        state.studyCompanion.topics[topicKey] = {
          id: 'top_' + Date.now(),
          name: classification.topic,
          subject: classification.subject || 'General Study',
          state: 'STUDIED',
          studySeconds: 15,
          firstObserved: new Date().toISOString(),
          lastStudied: new Date().toISOString(),
        };
      } else {
        const top = state.studyCompanion.topics[topicKey];
        top.lastStudied = new Date().toISOString();
        if (top.state === 'DISCOVERED') top.state = 'STUDIED';
      }
    }

    updateAiLiveClassificationUI(classification);
    renderCompanionTimeline();

    if (classification.activity_type === 'EDUCATIONAL_VIDEO') {
      checkMonitorScreenForVideoProgress(canvas);
    }
    if (targetCourse?.type === COURSE_TYPES.PDF) {
      checkMonitorScreenForPdfProgress(canvas, classification);
    }

    // MemeFocus Integration: Trigger warning -> meme when AI sees non-study distraction!
    if (typeof MemeFocusEngine !== 'undefined') {
      const cfg = MemeFocusEngine.getConfig();
      const isDistracted = classification.activity_type === 'DISTRACTION' ||
        classification.is_study_related === false ||
        (cfg.triggerOnInactive && classification.activity_type === 'INACTIVE');

      if (cfg.enabled && cfg.triggerOnAiDistraction) {
        if (isDistracted) {
          MemeFocusEngine.triggerDistraction({
            source: 'AI Study Monitor',
            reason: classification.reason || `Detected ${classification.topic || classification.activity_type}`,
            topic: classification.topic,
            subject: getActiveCourse()?.title || classification.subject,
          });
        } else if (classification.activity_type !== 'INACTIVE' && classification.activity_type !== 'BREAK') {
          MemeFocusEngine.markFocused();
        }
      }
    }
  } catch (err) {
    console.error('AI Classification error:', err);
    if (hubLock) {
      hubLock.textContent = 'Inference Error';
      hubLock.className = 'px-2.5 py-1.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-[11px] font-mono text-rose-300';
    }
  } finally {
    state.aiMonitor.isAiRequestInFlight = false;
    if (hubLock && !hubLock.textContent.includes('Error')) {
      hubLock.textContent = 'AI Ready';
      hubLock.className = 'px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] font-mono text-emerald-400';
    }
    if (modalLock && !modalLock.textContent.includes('Error')) {
      modalLock.textContent = 'Ollama Idle (Ready)';
      modalLock.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-800 text-emerald-400 border border-slate-700';
    }
  }
}

function updateCompanionLiveMetricsDisplay() {
  const total = state.aiMonitor.totalElapsedSec;
  const focused = state.aiMonitor.focusedSec;
  const idle = state.aiMonitor.idleSec;
  const unknown = state.aiMonitor.unknownSec || 0;
  const video = state.aiMonitor.activityBreakdown.EDUCATIONAL_VIDEO || 0;
  const problem = state.aiMonitor.activityBreakdown.PROBLEM_SOLVING || 0;
  const distraction = state.aiMonitor.distractionSec;
  const verifiedTotal = focused + idle + unknown;
  const hasAiCheck = (state.aiMonitor.aiInferenceCount || 0) > 0 && verifiedTotal > 0;
  const effPct = hasAiCheck ? Math.min(100, Math.round((focused / verifiedTotal) * 100)) : null;

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('hubTotalTime', formatSeconds(total));
  setTxt('hubFocusedTime', formatSeconds(focused));
  setTxt('hubVideoTime', formatSeconds(video));
  setTxt('hubProblemSolvingTime', formatSeconds(problem));
  setTxt('hubDistractionTime', formatSeconds(distraction));
  setTxt('hubEfficiencyScore', effPct === null ? '--%' : `${effPct}%`);

  const effBarEl = document.getElementById('hubEfficiencyBar');
  if (effBarEl) effBarEl.style.width = `${effPct === null ? 0 : effPct}%`;
  const effLabelEl = document.getElementById('hubEfficiencyLabel');
  if (effLabelEl) {
    effLabelEl.textContent = effPct === null
      ? (state.aiMonitor.isRunning ? '⏳ Awaiting first AI verification...' : 'Idle — Start monitoring to measure real focus')
      : effPct >= 85
      ? `🔥 ${effPct}% Verified Focus Ratio (Elite)`
      : effPct >= 70
      ? `⚡ ${effPct}% Verified Focus Ratio (Solid Focus)`
      : `💡 ${effPct}% Verified Focus Ratio (Idle / Distractions Detected)`;
  }

  // Modal metrics
  setTxt('aiLiveTotalTime', formatSeconds(total));
  setTxt('aiLiveFocusedTime', formatSeconds(focused));
  setTxt('aiLiveIdleTime', formatSeconds(idle));
  setTxt('aiLiveEfficiencyScore', effPct === null ? '--%' : `${effPct}%`);
  const mBar = document.getElementById('aiLiveEfficiencyBar');
  if (mBar) mBar.style.width = `${effPct === null ? 0 : effPct}%`;
  setTxt('aiLiveEfficiencyLabel', effPct === null ? '--% Focus' : `${effPct}% Focus`);
}

window.toggleCompanionPause = function () {
  state.aiMonitor.isPaused = !state.aiMonitor.isPaused;
  const btnText = document.getElementById('hubPauseText');
  const btnIcon = document.getElementById('hubPauseIcon');
  if (btnText) btnText.textContent = state.aiMonitor.isPaused ? 'Resume' : 'Pause';
  if (btnIcon) btnIcon.setAttribute('data-lucide', state.aiMonitor.isPaused ? 'play' : 'pause');
  showToast(state.aiMonitor.isPaused ? 'AI Study Companion paused.' : 'AI Study Companion resumed.', state.aiMonitor.isPaused ? 'info' : 'success');
  refreshIcons();
};

window.sampleCompanionNow = function () {
  if (state.aiMonitor.isAiRequestInFlight) {
    showToast('Ollama request already in progress, please wait...', 'warning');
    return;
  }
  sampleCompanionScreenFrame(true);
  showToast('Evaluating screen frame with Ollama qwen3.5:0.8b...', 'info');
};

window.finishCompanionSession = async function () {
  if (state.aiMonitor.clockTimerId) {
    clearInterval(state.aiMonitor.clockTimerId);
    state.aiMonitor.clockTimerId = null;
  }
  if (state.aiMonitor.sampleTimerId) {
    clearInterval(state.aiMonitor.sampleTimerId);
    state.aiMonitor.sampleTimerId = null;
  }

  try {
    state.aiMonitor.stream?.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
    state.aiMonitor.stream = null;
  } catch (e) {}

  ['companionCaptureVideo', 'aiMonitorVideo'].forEach((id) => {
    const v = document.getElementById(id);
    if (v) v.srcObject = null;
  });

  state.aiMonitor.isRunning = false;
  state.aiMonitor.isPaused = false;
  state.aiMonitor.isAiRequestInFlight = false;
  state.aiMonitor.prev32Grid = null;

  const totalSec = state.aiMonitor.totalElapsedSec;
  const focusedSec = state.aiMonitor.focusedSec;
  const verifiedTotal = focusedSec + (state.aiMonitor.idleSec || 0) + (state.aiMonitor.unknownSec || 0);
  const effPct = verifiedTotal > 0 ? Math.min(100, Math.round((focusedSec / verifiedTotal) * 100)) : 0;

  const cur = state.studyCompanion.currentSession;
  if (cur) {
    cur.isActive = false;
    cur.endTime = Date.now();
    cur.totalDurationSec = totalSec;
    cur.focusedSec = focusedSec;
    cur.distractionSec = state.aiMonitor.distractionSec;
    cur.efficiencyRatio = Number((effPct / 100).toFixed(2));

    if (focusedSec >= 15) {
      if (!Array.isArray(state.studyCompanion.sessions)) state.studyCompanion.sessions = [];
      state.studyCompanion.sessions.unshift(JSON.parse(JSON.stringify(cur)));

      const activeCourse = state.courses.find((c) => c.id === state.aiMonitor.targetCourseId) || getActiveCourse();
      const dominantMode = (cur.readingSec || 0) >= (cur.educationalVideoSec || 0) && (cur.readingSec || 0) > 0
        ? 'reading'
        : (cur.problemSolvingSec || 0) > (cur.educationalVideoSec || 0)
        ? 'problem_solving'
        : activeCourse?.type === COURSE_TYPES.PDF
        ? 'reading'
        : 'general';

      // Only count pages genuinely dwelled on (>= 10s focused), never unverified page jumps
      const pagesRead = activeCourse?.type === COURSE_TYPES.PDF
        ? (state.aiMonitor.verifiedPagesSet?.size || 0)
        : 0;

      logStudySession({
        courseId: activeCourse?.id,
        deltaSeconds: focusedSec,
        pagesRead,
        method: 'ai_study_companion',
        studyMode: dominantMode,
        notes: `AI Study Companion: ${effPct}% Focus (${formatDurationHuman(focusedSec)} studied${pagesRead > 0 ? ` • +${pagesRead} verified pages` : ''})`,
      });

      awardCompanionXp(25, 'Completed Study Session');
      if (effPct >= 85 && focusedSec >= 300) awardCompanionXp(20, 'Elite Focus Bonus (85%+ Focus)');
    }
  }

  // Zero out live counters before saving & rendering so getTodayStudySeconds doesn't double add
  state.aiMonitor.focusedSec = 0;
  state.aiMonitor.totalElapsedSec = 0;
  state.aiMonitor.unknownSec = 0;
  state.aiMonitor.aiInferenceCount = 0;
  state.aiMonitor.pendingJumpPage = null;
  document.getElementById('hubConfirmJumpPill')?.classList.add('hidden');

  if (typeof MemeFocusEngine !== 'undefined' && MemeFocusEngine.lastContext?.source === 'AI Study Monitor') {
    MemeFocusEngine.markFocused();
  }

  setCompanionCaptureControlsUI(false);
  saveState();
  renderAll();

  if (window.confetti && typeof confetti === 'function') {
    confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
  }
  showToast(`Session recorded: ${formatDurationHuman(focusedSec)} studied (${effPct}% focus)!`, 'success');

  window.switchCompanionSubTab('recall');
  setTimeout(() => window.generateRecallQuizForRecentTopics(), 400);
};

window.startAiScreenSession = window.startCompanionScreenSession;
window.toggleAiPause = window.toggleCompanionPause;
window.sampleAiNow = window.sampleCompanionNow;
window.stopAiSessionAndAnalyze = window.finishCompanionSession;
window.saveAiReportToProgress = () => window.closeAiMonitorModal();

window.openAiMonitorModal = function () {
  const modal = document.getElementById('modalAiMonitor');
  if (!modal) return;
  const select = document.getElementById('aiMonitorCourseSelect');
  if (select) {
    select.innerHTML = '';
    state.courses.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.title;
      if (c.id === state.activeCourseId) opt.selected = true;
      select.appendChild(opt);
    });
  }
  OllamaVisionService.checkStatus();
  window.openModal('modalAiMonitor');
};

window.closeAiMonitorModal = () => window.closeModal('modalAiMonitor');

function updateAiLiveClassificationUI(result) {
  const activityLabels = {
    READING: { label: 'Reading PDF / Book', color: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' },
    FOCUSED_STUDY: { label: 'Focused Study', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
    EDUCATIONAL_VIDEO: { label: 'Educational Video', color: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
    NOTE_TAKING: { label: 'Note Taking', color: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
    PROBLEM_SOLVING: { label: 'Problem Solving', color: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
    DISTRACTION: { label: 'Distraction', color: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
    BREAK: { label: 'Break', color: 'bg-slate-500/20 text-slate-300 border-slate-500/40' },
    INACTIVE: { label: 'Inactive / Idle', color: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
    UNKNOWN: { label: 'Unknown Activity', color: 'bg-violet-500/20 text-violet-300 border-violet-500/40' },
  };

  const info = activityLabels[result.activity_type] || activityLabels.UNKNOWN;
  const hubActivityBadge = document.getElementById('hubActivityBadge');
  const modalActivityBadge = document.getElementById('aiLiveActivityBadge');
  if (hubActivityBadge) {
    hubActivityBadge.textContent = info.label;
    hubActivityBadge.className = `px-3 py-1 rounded-full text-xs font-extrabold border ${info.color}`;
  }
  if (modalActivityBadge) {
    modalActivityBadge.textContent = info.label;
    modalActivityBadge.className = `px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${info.color}`;
  }

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('hubSubjectTag', result.subject || 'General Study');
  setTxt('hubTopicTag', result.topic || 'Active');
  setTxt('hubEngagementPill', `ENGAGEMENT: ${result.engagement || 'UNKNOWN'}`);
  setTxt('hubConfidencePill', `CONFIDENCE: ${result.confidence != null ? Math.round(result.confidence * 100) + '%' : 'N/A'}`);
  setTxt('aiLiveSubjectPill', result.subject || 'Study');
  setTxt('aiLiveTopicPill', result.topic || 'Active');

  const evidenceHtml = `
    <div class="space-y-1">
      <div>${(result.evidence || []).map((e) => `• ${escapeHtml(e)}`).join('<br/>') || 'Visual classification active'}</div>
      ${result.reason ? `<div class="text-slate-400 text-[10px] mt-0.5"><strong>Reason:</strong> ${escapeHtml(result.reason)}</div>` : ''}
    </div>
  `;
  const hubEvidenceBox = document.getElementById('hubEvidenceBox');
  const modalEvidenceBox = document.getElementById('aiLiveEvidenceBox');
  if (hubEvidenceBox) hubEvidenceBox.innerHTML = evidenceHtml;
  if (modalEvidenceBox) modalEvidenceBox.innerHTML = evidenceHtml;

  const isDistraction = result.activity_type === 'DISTRACTION' || result.is_study_related === false;
  const hubDistractionAlert = document.getElementById('hubDistractionAlert');
  const hubDistractionText = document.getElementById('hubDistractionAlertText');
  if (hubDistractionAlert) {
    hubDistractionAlert.classList.toggle('hidden', !isDistraction);
    if (isDistraction && hubDistractionText) {
      hubDistractionText.textContent = result.reason || `Screen shows non-study content (${result.topic || result.activity_type}). Refocus to keep your streak!`;
    }
  }
}

// ================= GAMIFICATION ENGINE =================

function getCompanionLevelTitle(lvl) {
  if (lvl <= 1) return 'Novice Scholar';
  if (lvl === 2) return 'Apprentice Learner';
  if (lvl === 3) return 'Focused Explorer';
  if (lvl === 4) return 'Knowledge Craftsman';
  if (lvl === 5) return 'Deep Work Practitioner';
  return 'Master of Focus';
}

function awardCompanionXp(amount, reason) {
  if (!state.studyCompanion.gamification) {
    state.studyCompanion.gamification = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION.gamification));
  }
  const gam = state.studyCompanion.gamification;
  const todayStr = getTodayDateString();

  if (gam.dailyXpDate !== todayStr) {
    gam.dailyXpEarned = 0;
    gam.dailyXpDate = todayStr;
  }

  const remaining = Math.max(0, (gam.dailyXpCap || 500) - (gam.dailyXpEarned || 0));
  const gain = Math.min(amount, remaining);

  if (gain > 0) {
    gam.xp = (gam.xp || 0) + gain;
    gam.dailyXpEarned = (gam.dailyXpEarned || 0) + gain;
    showToast(`+${gain} XP: ${reason}`, 'success');
  } else if (amount > 0) {
    showToast(`Daily XP Cap reached (${gam.dailyXpCap || 500} XP). Keep studying for mastery!`, 'info');
  }

  const oldLvl = gam.level || 1;
  const newLvl = Math.floor(Math.sqrt((gam.xp || 0) / 50)) + 1;
  if (newLvl > oldLvl) {
    gam.level = newLvl;
    showToast(`🎉 Level Up! You are now Level ${newLvl}: ${getCompanionLevelTitle(newLvl)}!`, 'success');
    if (window.confetti && typeof confetti === 'function') {
      confetti({ particleCount: 90, spread: 90, origin: { y: 0.5 } });
    }
  }

  checkMilestoneBadges();
  checkWeeklyChallenges();
  saveState();
  if (typeof renderNavbar === 'function') renderNavbar();
  if (state.activeMainTab === 'companion' && state.activeCompanionSubTab === 'rewards') {
    renderCompanionRewards();
  }
}

function checkMilestoneBadges() {
  const gam = state.studyCompanion.gamification;
  const sessions = state.studyCompanion.sessions || [];
  const topics = Object.values(state.studyCompanion.topics || {});
  const streak = calculateStreakDays();
  const totalSec = Object.values(state.dailyLogs).reduce((acc, d) => acc + (d.totalSeconds || 0), 0);

  const BADGE_DEFS = [
    { id: 'b_first_session', title: 'First Focus', desc: 'Completed your first study session', icon: 'zap', check: () => sessions.length > 0 || totalSec > 0 },
    { id: 'b_deep_focus', title: 'Laser Focus', desc: 'Achieved 85%+ focus efficiency in a session', icon: 'flame', check: () => sessions.some((s) => (s.efficiencyRatio || 0) >= 0.85) },
    { id: 'b_recall_ace', title: 'Recall Master', desc: 'Verified topic understanding with Active Recall (70%+)', icon: 'brain', check: () => topics.some((t) => t.state === 'RECALL_VERIFIED') },
    { id: 'b_streak_3', title: 'Consistent Mind', desc: 'Maintained a 3-day study streak', icon: 'calendar', check: () => streak >= 3 },
    { id: 'b_cartographer', title: 'Knowledge Mapper', desc: 'Discovered 5+ academic topics', icon: 'map', check: () => topics.length >= 5 },
    { id: 'b_reward_claimed', title: 'Well Deserved', desc: 'Redeemed your first real-world reward', icon: 'gift', check: () => (state.studyCompanion.redemptions || []).length > 0 },
    { id: 'b_ten_hours', title: '10-Hour Club', desc: 'Logged 10 hours of focused study', icon: 'clock', check: () => totalSec >= 36000 },
  ];

  if (!Array.isArray(gam.badges)) gam.badges = [];
  BADGE_DEFS.forEach((b) => {
    if (!gam.badges.some((u) => u.id === b.id) && b.check()) {
      gam.badges.push({ id: b.id, title: b.title, desc: b.desc, icon: b.icon, unlockedAt: new Date().toISOString() });
      showToast(`🏆 Milestone Badge Unlocked: ${b.title}!`, 'success');
    }
  });
}

function checkWeeklyChallenges() {
  const gam = state.studyCompanion.gamification;
  const sessions = state.studyCompanion.sessions || [];
  const topics = Object.values(state.studyCompanion.topics || {});
  const todaySec = getTodayStudySeconds();
  if (!Array.isArray(gam.challenges)) {
    gam.challenges = JSON.parse(JSON.stringify(DEFAULT_STUDY_COMPANION.gamification.challenges));
  }

  gam.challenges.forEach((ch) => {
    if (ch.completed) return;
    let satisfied = false;
    if (ch.id === 'ch_first_session') satisfied = sessions.length > 0 || todaySec > 0;
    else if (ch.id === 'ch_focus_30') satisfied = todaySec >= 1800;
    else if (ch.id === 'ch_recall_verified') satisfied = topics.some((t) => t.state === 'RECALL_VERIFIED');
    else if (ch.id === 'ch_zero_distraction') satisfied = sessions.some((s) => (s.totalDurationSec || 0) >= 1500 && (s.efficiencyRatio || 0) >= 0.85);

    if (satisfied) {
      ch.completed = true;
      awardCompanionXp(ch.xp, `Completed challenge: ${ch.title}`);
    }
  });
}

// ================= STUDY COMPANION HUB RENDERERS =================

function renderStudyCompanionHub() {
  checkInsecureContextNotice();
  if (typeof populateHubCourseSelect === 'function') populateHubCourseSelect();
  if (typeof updateCourseProgressBars === 'function') updateCourseProgressBars();
  updateCompanionLiveMetricsDisplay();
  renderCompanionSubPanels();
}

function checkInsecureContextNotice() {
  if (window.isSecureContext !== false) return;
  const alertBox = document.getElementById('hubScreenCaptureAlert');
  const titleEl = document.getElementById('hubScreenCaptureAlertTitle');
  const detailEl = document.getElementById('hubScreenCaptureAlertDetail');
  const rawEl = document.getElementById('hubScreenCaptureAlertRaw');
  const btnNewTab = document.getElementById('btnOpenNewWindowCapture');

  if (alertBox) {
    alertBox.classList.remove('hidden');
    alertBox.className = 'p-4 rounded-xl bg-amber-950/70 border border-amber-500/60 text-xs text-amber-200 flex flex-col sm:flex-row items-start justify-between gap-3';
    if (titleEl) {
      titleEl.className = 'font-bold text-amber-300 text-sm flex items-center gap-1.5';
      titleEl.innerHTML = '<i data-lucide="shield-alert" class="w-4 h-4 text-amber-400"></i> HTTPS Connection Required for Screen Sharing';
    }
    if (detailEl) detailEl.textContent = `You are accessing StreamPulse over HTTP (${window.location.origin}). Please switch to secure HTTPS port 3443 for screen capture.`;
    if (rawEl) rawEl.textContent = `HTTPS Address: https://${window.location.hostname}:3443/`;
    if (btnNewTab) {
      btnNewTab.href = `https://${window.location.hostname}:3443${window.location.pathname}${window.location.search}${window.location.hash}`;
      btnNewTab.target = '_self';
      btnNewTab.className = 'px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shrink-0';
      btnNewTab.innerHTML = '<i data-lucide="shield-check" class="w-3.5 h-3.5"></i><span>Switch to HTTPS (Port 3443)</span>';
      btnNewTab.classList.remove('hidden');
    }
    refreshIcons();
  }
}

window.switchCompanionSubTab = function (subTab) {
  state.activeCompanionSubTab = subTab;
  ['timeline', 'recall', 'analytics', 'coach', 'rewards'].forEach((t) => {
    const cap = t.charAt(0).toUpperCase() + t.slice(1);
    const btn = document.getElementById(`subTabBtn${cap}`);
    const panel = document.getElementById(`panelCompanion${cap}`);
    if (t === subTab) {
      panel?.classList.remove('hidden');
      if (btn) btn.className = 'px-4 py-2 rounded-xl transition bg-indigo-600 text-white flex items-center gap-2 shrink-0';
    } else {
      panel?.classList.add('hidden');
      if (btn) btn.className = 'px-4 py-2 rounded-xl transition text-slate-400 hover:text-white hover:bg-slate-800/70 flex items-center gap-2 shrink-0';
    }
  });
  renderCompanionSubPanels();
  refreshIcons();
};

function renderCompanionSubPanels() {
  const subTab = state.activeCompanionSubTab || 'timeline';
  if (subTab === 'timeline') renderCompanionTimeline();
  else if (subTab === 'recall') renderKnowledgeMatrix();
  else if (subTab === 'analytics') renderCompanionAnalytics();
  else if (subTab === 'coach') renderCompanionCoach();
  else if (subTab === 'rewards') renderCompanionRewards();
}

function renderCompanionTimeline() {
  const liveList = document.getElementById('companionLiveTimelineList');
  const pastList = document.getElementById('companionPastSessionsList');
  const pastCount = document.getElementById('companionPastSessionCount');

  if (liveList) {
    const timeline = state.studyCompanion.currentSession?.timeline || [];
    if (timeline.length === 0) {
      liveList.innerHTML = '<div class="text-xs text-slate-500 italic py-4 text-center">No activities recorded yet. Click "Start Screen Sharing" above to track reading, problem solving, or lectures!</div>';
    } else {
      liveList.innerHTML = timeline.slice(0, 15).map((item) => {
        const isDistraction = item.activity_type === 'DISTRACTION' || item.is_study_related === false;
        const badgeClass = isDistraction ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
        return `
          <div class="flex items-start justify-between gap-3 pt-2 text-xs">
            <div class="space-y-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-mono text-slate-400 text-[11px]">${escapeHtml(item.timestamp)}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${badgeClass}">${escapeHtml(item.activity_type.replace(/_/g, ' '))}</span>
                <span class="font-semibold text-white">${escapeHtml(item.subject || 'Study')}</span>
                <span class="text-cyan-400 font-mono text-[11px]">${item.topic ? `• ${escapeHtml(item.topic)}` : ''}</span>
              </div>
              <div class="text-slate-300 text-[11px] pl-1 border-l-2 border-slate-700">${escapeHtml((item.evidence && item.evidence[0]) || item.reason || 'Visual analysis')}</div>
            </div>
            <button onclick="window.openCorrectActivityModal('${escapeHtml(item.id)}')" class="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition shrink-0" title="Correct Classification">
              <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        `;
      }).join('');
    }
  }

  if (pastList) {
    const sessions = state.studyCompanion.sessions || [];
    if (pastCount) pastCount.textContent = `${sessions.length} sessions recorded`;
    if (sessions.length === 0) {
      pastList.innerHTML = '<div class="text-xs text-slate-500 italic py-4 text-center">Completed AI study sessions will appear here.</div>';
    } else {
      pastList.innerHTML = sessions.slice(0, 10).map((s) => {
        const dateStr = new Date(s.startTime).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        const effPct = Math.round((s.efficiencyRatio || 1) * 100);
        return `
          <div class="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-2.5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-white text-xs">${escapeHtml(dateStr)}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">${formatDurationHuman(s.focusedSec)} Focused</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono ${effPct >= 80 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'} font-bold">${effPct}% Efficiency</span>
              </div>
              <button onclick="window.generateRecallQuizForRecentTopics()" class="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white text-[11px] font-semibold transition self-start sm:self-auto">
                <i data-lucide="brain" class="w-3 h-3 text-cyan-300"></i>
                <span>Test Recall</span>
              </button>
            </div>
            ${s.topics && s.topics.length > 0 ? `<div class="flex flex-wrap gap-1">${s.topics.map((t) => `<span class="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 font-mono text-[10px]">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
          </div>
        `;
      }).join('');
    }
  }
  refreshIcons();
}

function renderKnowledgeMatrix() {
  const grid = document.getElementById('companionTopicsGrid');
  if (!grid) return;

  const topics = Object.values(state.studyCompanion.topics || {});
  const filter = state.selectedTopicFilter || 'ALL';

  document.querySelectorAll('.topic-filter-btn').forEach((btn) => {
    btn.className = btn.getAttribute('data-filter') === filter
      ? 'topic-filter-btn px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-medium'
      : 'topic-filter-btn px-2.5 py-1 rounded-lg text-slate-400 hover:text-white';
  });

  const filtered = filter === 'ALL' ? topics : topics.filter((t) => t.state === filter);
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="text-xs text-slate-500 italic py-6 text-center col-span-full">${filter === 'ALL' ? 'No topics observed yet. Start studying or run Active Recall!' : `No topics with state "${escapeHtml(filter)}".`}</div>`;
    return;
  }

  const stateStyles = {
    DISCOVERED: 'bg-slate-800 text-slate-300 border-slate-700',
    STUDIED: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    PRACTICED: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    RECALL_VERIFIED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-bold',
    NEEDS_REVISION: 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-bold',
  };

  grid.innerHTML = filtered.map((top) => `
    <div class="glass-panel p-4 rounded-xl border border-slate-800 space-y-3 flex flex-col justify-between">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-950/60 text-indigo-300 border border-indigo-500/30 font-semibold">${escapeHtml(top.subject || 'Study')}</span>
          <span class="px-2 py-0.5 rounded text-[10px] font-mono border ${stateStyles[top.state] || stateStyles.DISCOVERED}">${escapeHtml((top.state || 'DISCOVERED').replace(/_/g, ' '))}</span>
        </div>
        <h4 class="text-sm font-bold text-white">${escapeHtml(top.name)}</h4>
        <div class="text-xs text-slate-400">Total Study: <span class="font-mono text-cyan-300">${formatDurationHuman(top.studySeconds || 0)}</span></div>
      </div>
      <button onclick="window.startTopicRecallQuiz('${escapeHtml(top.name).replace(/'/g, "\\'")}')" class="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white text-xs font-semibold transition">
        <i data-lucide="check-check" class="w-3.5 h-3.5 text-cyan-300"></i>
        <span>Verify Recall</span>
      </button>
    </div>
  `).join('');
  refreshIcons();
}

window.filterTopicMatrix = function (filter) {
  state.selectedTopicFilter = filter;
  renderKnowledgeMatrix();
};

window.startTopicRecallQuiz = function (topicName) {
  window.generateRecallQuizForRecentTopics([topicName]);
};

window.generateRecallQuizForRecentTopics = async function (specificTopics = null) {
  const quizCard = document.getElementById('companionQuizCard');
  const titleText = document.getElementById('quizTitleText');
  const statusBadge = document.getElementById('quizStatusBadge');
  const container = document.getElementById('quizQuestionsContainer');
  const btnSubmit = document.getElementById('btnSubmitRecallAnswers');
  if (!quizCard || !container) return;

  quizCard.classList.remove('hidden');
  let topics = specificTopics;
  if (!topics || topics.length === 0) {
    const curTopics = state.studyCompanion.currentSession?.topics || [];
    const allTopics = Object.values(state.studyCompanion.topics || {}).map((t) => t.name);
    topics = curTopics.length > 0 ? curTopics : allTopics.slice(-3);
  }
  if (!topics || topics.length === 0) {
    const activeCourse = getActiveCourse();
    topics = [activeCourse?.title || 'Core Principles & Definitions', 'Practical Applications', 'Common Pitfalls'];
  }

  if (titleText) titleText.textContent = `Active Recall: ${topics.slice(0, 3).join(', ')}`;
  if (statusBadge) statusBadge.textContent = 'Generating with qwen3.5:0.8b...';
  if (btnSubmit) btnSubmit.disabled = true;

  container.innerHTML = '<div class="p-6 text-center text-xs text-slate-300 space-y-2"><div class="w-6 h-6 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto"></div><p>Generating 3 targeted active recall questions...</p></div>';

  try {
    const quizData = await OllamaVisionService.generateRecallQuestions(topics);
    state.studyCompanion.activeRecall.currentQuiz = {
      id: 'quiz_' + Date.now(),
      title: quizData.title || `Verification: ${topics.join(', ')}`,
      questions: quizData.questions || [],
      startedAt: Date.now(),
    };

    if (statusBadge) statusBadge.textContent = `${quizData.questions.length} Questions`;
    if (btnSubmit) btnSubmit.disabled = false;

    container.innerHTML = quizData.questions.map((q, idx) => `
      <div class="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300 font-mono">Q${idx + 1}</span>
          <span class="text-[11px] font-mono text-cyan-400">${escapeHtml(q.topic || 'Concept')}</span>
        </div>
        <p class="text-xs sm:text-sm font-semibold text-white">${escapeHtml(q.question)}</p>
        <textarea data-qid="${escapeHtml(q.id)}" rows="2" placeholder="Explain in your own words..." class="recall-answer-input w-full bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"></textarea>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<div class="p-4 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300"><strong>Could not generate quiz:</strong> ${escapeHtml(err.message)}</div>`;
    if (statusBadge) statusBadge.textContent = 'Error';
  }
};

window.submitRecallQuizAnswers = async function () {
  const currentQuiz = state.studyCompanion.activeRecall?.currentQuiz;
  if (!currentQuiz || !currentQuiz.questions) return;

  const answers = [];
  document.querySelectorAll('.recall-answer-input').forEach((ta) => {
    const qid = ta.getAttribute('data-qid');
    const qObj = currentQuiz.questions.find((q) => q.id === qid);
    answers.push({
      questionId: qid,
      topic: qObj?.topic || 'Concept',
      question: qObj?.question || '',
      keyPoints: qObj?.keyPoints || [],
      studentAnswer: ta.value.trim() || 'No answer provided',
    });
  });

  const btnSubmit = document.getElementById('btnSubmitRecallAnswers');
  const statusBadge = document.getElementById('quizStatusBadge');
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div><span>Evaluating...</span>';
  }
  if (statusBadge) statusBadge.textContent = 'Evaluating Answers...';

  try {
    const evalResult = await OllamaVisionService.evaluateRecallAnswers(answers);
    const score = Math.round(evalResult.overallScore || 0);
    const container = document.getElementById('quizQuestionsContainer');

    if (container) {
      container.innerHTML = `
        <div class="p-4 rounded-xl ${score >= 70 ? 'bg-emerald-950/40 border border-emerald-500/40' : 'bg-amber-950/40 border border-amber-500/40'} space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-sm font-bold text-white">Evaluation Result</span>
            <span class="px-3 py-1 rounded-full text-xs font-mono font-extrabold ${score >= 70 ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}">Score: ${score}%</span>
          </div>
          <p class="text-xs text-slate-200">${escapeHtml(evalResult.summaryFeedback || 'Evaluation complete.')}</p>
        </div>
        <div class="space-y-3 pt-2">
          ${(evalResult.evaluations || []).map((ev, idx) => {
            const orig = currentQuiz.questions.find((q) => q.id === ev.questionId) || currentQuiz.questions[idx];
            return `
              <div class="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5 text-xs">
                <div class="flex justify-between font-mono">
                  <span class="font-bold text-white">Q${idx + 1}: ${escapeHtml(orig?.question || 'Question')}</span>
                  <span class="text-cyan-400 font-bold">${ev.score || 0}%</span>
                </div>
                <div class="text-slate-300"><strong>Feedback:</strong> ${escapeHtml(ev.feedback)}</div>
                ${ev.missingConcepts?.length ? `<div class="text-[11px] text-amber-300"><strong>Missing:</strong> ${escapeHtml(ev.missingConcepts.join(', '))}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    currentQuiz.questions.forEach((q) => {
      const tKey = (q.topic || '').toLowerCase().trim();
      if (tKey && state.studyCompanion.topics[tKey]) {
        state.studyCompanion.topics[tKey].state = score >= 70 ? 'RECALL_VERIFIED' : 'NEEDS_REVISION';
      }
    });

    if (score >= 70) {
      awardCompanionXp(50, `Active Recall Mastery (${score}% Score)`);
      if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
    } else {
      awardCompanionXp(15, `Recall Attempt (${score}%)`);
    }

    if (!Array.isArray(state.studyCompanion.activeRecall.history)) state.studyCompanion.activeRecall.history = [];
    state.studyCompanion.activeRecall.history.unshift({ ...currentQuiz, evalResult, score, completedAt: new Date().toISOString() });

    if (btnSubmit) {
      btnSubmit.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i><span>Quiz Completed</span>';
      btnSubmit.disabled = true;
    }
    if (statusBadge) statusBadge.textContent = `Completed (${score}%)`;

    saveState();
    renderKnowledgeMatrix();
  } catch (err) {
    showToast('Evaluation error: ' + err.message, 'error');
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = '<span>Submit for AI Evaluation</span>';
    }
  }
};

function renderCompanionAnalytics() {
  const sessions = state.studyCompanion.sessions || [];
  let activeNonVideoSec = 0;
  let passiveVideoSec = 0;
  let distractionSec = 0;
  let interruptions = 0;

  sessions.forEach((s) => {
    const vidSec = s.educationalVideoSec || 0;
    const focSec = s.focusedSec || 0;
    passiveVideoSec += vidSec;
    activeNonVideoSec += Math.max(0, focSec - vidSec);
    distractionSec += s.distractionSec || 0;
    interruptions += s.interruptions || 0;
  });

  // Also include normal manual/timer non-video sessions logged in dailyLogs!
  Object.values(state.dailyLogs).forEach((d) => {
    (d.sessions || []).forEach((sess) => {
      if (sess.method === 'timer' || sess.method === 'pomodoro' || sess.method === 'manual' || sess.method === 'pdf_pages') {
        if (sess.studyMode === 'video') passiveVideoSec += sess.deltaSeconds || 0;
        else activeNonVideoSec += sess.deltaSeconds || 0;
      }
    });
  });

  const totalStudy = activeNonVideoSec + passiveVideoSec + distractionSec;
  const activePct = totalStudy > 0 ? Math.round((activeNonVideoSec / totalStudy) * 100) : 0;
  const passivePct = totalStudy > 0 ? Math.round((passiveVideoSec / totalStudy) * 100) : 0;
  const distractionPct = totalStudy > 0 ? Math.round((distractionSec / totalStudy) * 100) : 0;

  const setBar = (valId, barId, sec, pct) => {
    const v = document.getElementById(valId);
    const b = document.getElementById(barId);
    if (v) v.textContent = `${formatDurationHuman(sec)} (${pct}%)`;
    if (b) b.style.width = `${pct}%`;
  };
  setBar('analyticsActiveStudyVal', 'analyticsActiveBar', activeNonVideoSec, activePct);
  setBar('analyticsPassiveStudyVal', 'analyticsPassiveBar', passiveVideoSec, passivePct);
  setBar('analyticsDistractionVal', 'analyticsDistractionBar', distractionSec, distractionPct);

  const avgSec = sessions.length > 0 ? Math.round((activeNonVideoSec + passiveVideoSec) / sessions.length) : 0;
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('analyticsAvgFocusBlock', formatDurationHuman(avgSec));
  setTxt('analyticsTotalInterruptions', String(interruptions));
  const past7Sec = getPast7DaysData().reduce((acc, d) => acc + (d.totalSec || 0), 0);
  setTxt('analyticsWeeklyTotal', formatDurationHuman(past7Sec));
  const lifetimeEff = totalStudy > 0 ? Math.round(((activeNonVideoSec + passiveVideoSec) / totalStudy) * 100) : 100;
  setTxt('analyticsLifetimeFocusScore', `${lifetimeEff}%`);

  const subjectsList = document.getElementById('analyticsSubjectsList');
  if (subjectsList) {
    const subjectMap = {};
    Object.values(state.studyCompanion.topics || {}).forEach((t) => {
      const sub = t.subject || 'General Study';
      if (!subjectMap[sub]) subjectMap[sub] = { name: sub, studySec: 0, topicCount: 0 };
      subjectMap[sub].studySec += t.studySeconds || 0;
      subjectMap[sub].topicCount++;
    });

    const entries = Object.values(subjectMap).sort((a, b) => b.studySec - a.studySec);
    subjectsList.innerHTML = entries.length === 0
      ? '<div class="text-xs text-slate-500 italic py-4 col-span-full text-center">No subjects analyzed yet.</div>'
      : entries.map((s) => `
          <div class="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1 text-xs">
            <div class="flex justify-between font-bold text-white">
              <span>${escapeHtml(s.name)}</span>
              <span class="font-mono text-cyan-300">${formatDurationHuman(s.studySec)}</span>
            </div>
            <div class="text-[11px] text-slate-400">${s.topicCount} mapped topic${s.topicCount !== 1 ? 's' : ''}</div>
          </div>
        `).join('');
  }
}

function renderCompanionCoach() {
  const container = document.getElementById('companionCoachInsightsList');
  if (!container) return;

  const sessions = state.studyCompanion.sessions || [];
  const topics = Object.values(state.studyCompanion.topics || {});
  const needsRevision = topics.filter((t) => t.state === 'NEEDS_REVISION');
  const streak = calculateStreakDays();

  const insights = [
    {
      title: 'Study Consistency & Momentum',
      icon: 'flame',
      color: 'from-amber-500/20 to-orange-500/10 border-amber-500/30 text-amber-300',
      text: streak >= 3
        ? `Great dedication! You are on a ${streak}-day study streak.`
        : `Your study streak is at ${streak} ${streak === 1 ? 'day' : 'days'}. Log a focus or reading block today to build consistency!`,
    },
    {
      title: 'Topic Verification & Recall Health',
      icon: 'brain',
      color: 'from-cyan-500/20 to-indigo-500/10 border-cyan-500/30 text-cyan-300',
      text: needsRevision.length > 0
        ? `You have ${needsRevision.length} topic(s) marked "Needs Revision" (${needsRevision.map((t) => t.name).slice(0, 3).join(', ')}).`
        : 'All verified topics are up to date! Combine PDF reading with Active Recall quizzes for deeper retention.',
    },
    {
      title: 'Distraction & Focus Hygiene',
      icon: 'shield',
      color: 'from-indigo-500/20 to-violet-500/10 border-indigo-500/30 text-indigo-300',
      text: sessions.some((s) => (s.distractionSec || 0) > 300)
        ? 'Recent sessions had brief distractions. Try Pomodoro (25/5) focus blocks with closed social tabs.'
        : 'Strong focus control! Minimal distractions observed.',
    },
  ];

  container.innerHTML = insights.map((ins) => `
    <div class="p-4 rounded-xl bg-gradient-to-r ${ins.color} border space-y-1.5">
      <div class="flex items-center gap-2 font-bold text-xs sm:text-sm">
        <i data-lucide="${ins.icon}" class="w-4 h-4"></i>
        <span>${escapeHtml(ins.title)}</span>
      </div>
      <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(ins.text)}</p>
    </div>
  `).join('');
  refreshIcons();
}

window.refreshCoachInsights = function () {
  renderCompanionCoach();
  showToast('Coach insights refreshed.', 'info');
};

function renderCompanionRewards() {
  const gam = state.studyCompanion.gamification || DEFAULT_STUDY_COMPANION.gamification;
  const xp = gam.xp || 0;
  const level = gam.level || 1;
  const prevLevelXp = Math.pow(level - 1, 2) * 50;
  const nextLevelXp = Math.pow(level, 2) * 50;
  const pct = Math.min(100, Math.round((Math.max(0, xp - prevLevelXp) / Math.max(1, nextLevelXp - prevLevelXp)) * 100));

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('gamifyLevelTitle', `Level ${level}: ${getCompanionLevelTitle(level)}`);
  setTxt('gamifyLevelNumber', String(level));
  setTxt('gamifyCurrentXpLabel', `${xp} XP`);
  setTxt('gamifyNextLevelLabel', `Next Level: ${nextLevelXp} XP`);
  const barEl = document.getElementById('gamifyLevelProgressBar');
  if (barEl) barEl.style.width = `${pct}%`;
  setTxt('gamifyDailyXpText', `${gam.dailyXpEarned || 0} / ${gam.dailyXpCap || 500} XP`);
  setTxt('shopBalanceXpText', `${xp} XP`);

  const challengesList = document.getElementById('companionChallengesList');
  if (challengesList) {
    challengesList.innerHTML = (gam.challenges || []).map((ch) => `
      <div class="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between text-xs">
        <div class="flex items-center gap-2.5">
          <i data-lucide="${ch.completed ? 'check-circle' : 'circle'}" class="w-4 h-4 ${ch.completed ? 'text-emerald-400' : 'text-slate-600'} shrink-0"></i>
          <span class="font-bold ${ch.completed ? 'text-slate-400 line-through' : 'text-white'}">${escapeHtml(ch.title)}</span>
        </div>
        <span class="px-2.5 py-0.5 rounded font-mono font-bold text-[11px] ${ch.completed ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-300'}">+${ch.xp} XP</span>
      </div>
    `).join('');
  }

  const badgesGrid = document.getElementById('companionBadgesGrid');
  if (badgesGrid) {
    const unlocked = gam.badges || [];
    setTxt('companionBadgesUnlockedCount', `${unlocked.length} Unlocked`);
    const ALL_BADGES = [
      { id: 'b_first_session', title: 'First Focus', desc: '1st study session', icon: 'zap' },
      { id: 'b_deep_focus', title: 'Laser Focus', desc: '85%+ focus efficiency', icon: 'flame' },
      { id: 'b_recall_ace', title: 'Recall Master', desc: 'Active Recall verified', icon: 'brain' },
      { id: 'b_streak_3', title: 'Consistent', desc: '3-day streak', icon: 'calendar' },
      { id: 'b_cartographer', title: 'Knowledge Map', desc: '5+ topics mapped', icon: 'map' },
      { id: 'b_reward_claimed', title: 'Well Deserved', desc: '1st reward claimed', icon: 'gift' },
      { id: 'b_ten_hours', title: '10-Hour Club', desc: '10 hours logged', icon: 'clock' },
    ];
    badgesGrid.innerHTML = ALL_BADGES.map((b) => {
      const ok = unlocked.some((u) => u.id === b.id);
      return `
        <div class="p-3 rounded-xl border text-center space-y-1.5 transition ${ok ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-slate-900/40 border-slate-800 text-slate-600 opacity-60'}">
          <div class="w-8 h-8 rounded-lg ${ok ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-800 text-slate-500'} flex items-center justify-center mx-auto"><i data-lucide="${b.icon}" class="w-4 h-4"></i></div>
          <div class="text-[11px] font-bold text-white truncate">${escapeHtml(b.title)}</div>
          <div class="text-[9px] text-slate-400 leading-tight">${escapeHtml(b.desc)}</div>
        </div>
      `;
    }).join('');
  }

  const shopGrid = document.getElementById('companionRewardsGrid');
  if (shopGrid) {
    shopGrid.innerHTML = (state.studyCompanion.rewards || []).map((r) => {
      const canAfford = xp >= r.costXp;
      return `
        <div class="glass-panel p-4 rounded-xl border border-slate-800 flex flex-col justify-between space-y-3">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">${escapeHtml(r.category || 'Treat')}</span>
              <span class="font-mono text-xs font-black text-amber-300">${r.costXp} XP</span>
            </div>
            <h4 class="text-sm font-bold text-white">${escapeHtml(r.name)}</h4>
            <p class="text-xs text-slate-400">${escapeHtml(r.description || '')}</p>
          </div>
          <div class="flex items-center gap-2 pt-2 border-t border-slate-800/80">
            <button onclick="window.redeemRewardItem('${escapeHtml(r.id)}')" ${!canAfford ? 'disabled' : ''} class="flex-1 py-1.5 rounded-lg text-xs font-bold transition ${canAfford ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md' : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'}">Redeem (${r.costXp} XP)</button>
            <button onclick="window.openAddRewardModal('${escapeHtml(r.id)}')" class="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"><i data-lucide="edit-2" class="w-3.5 h-3.5"></i></button>
            <button onclick="window.deleteRewardItem('${escapeHtml(r.id)}')" class="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 transition"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
          </div>
        </div>
      `;
    }).join('');
  }

  const redemptionsList = document.getElementById('companionRedemptionsList');
  if (redemptionsList) {
    const redemptions = state.studyCompanion.redemptions || [];
    redemptionsList.innerHTML = redemptions.length === 0
      ? '<span class="italic text-slate-500">No rewards redeemed yet.</span>'
      : redemptions.slice(0, 5).map((red) => `
          <div class="flex items-center justify-between text-xs py-1">
            <span class="text-slate-200">Claimed <strong>${escapeHtml(red.name)}</strong> (-${red.costXp} XP)</span>
            <span class="font-mono text-slate-400 text-[11px]">${new Date(red.redeemedAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        `).join('');
  }
  refreshIcons();
}

window.openAddRewardModal = function (rewardId = null) {
  const r = rewardId ? (state.studyCompanion.rewards || []).find((x) => x.id === rewardId) : null;
  document.getElementById('rewardEditId').value = r?.id || '';
  document.getElementById('rewardInputName').value = r?.name || '';
  document.getElementById('rewardInputDesc').value = r?.description || '';
  document.getElementById('rewardInputCost').value = r?.costXp || 150;
  document.getElementById('rewardInputCategory').value = r?.category || 'Leisure';
  document.getElementById('modalRewardTitle').textContent = r ? 'Edit Reward' : 'Create Custom Reward';
  window.openModal('modalAddReward');
};

window.saveRewardItem = function (event) {
  if (event) event.preventDefault();
  const id = document.getElementById('rewardEditId')?.value;
  const name = document.getElementById('rewardInputName')?.value.trim();
  const desc = document.getElementById('rewardInputDesc')?.value.trim() || '';
  const cost = parseInt(document.getElementById('rewardInputCost')?.value || '100', 10);
  const cat = document.getElementById('rewardInputCategory')?.value || 'Leisure';
  if (!name) return;

  if (!Array.isArray(state.studyCompanion.rewards)) state.studyCompanion.rewards = [];
  if (id) {
    const r = state.studyCompanion.rewards.find((x) => x.id === id);
    if (r) Object.assign(r, { name, description: desc, costXp: cost, category: cat });
  } else {
    state.studyCompanion.rewards.push({ id: 'rew_' + Date.now(), name, description: desc, costXp: cost, category: cat, redeemedCount: 0 });
  }
  saveState();
  window.closeModal('modalAddReward');
  renderCompanionRewards();
  showToast('Reward saved successfully!', 'success');
};

window.deleteRewardItem = function (rewardId) {
  if (!confirm('Delete this custom reward?')) return;
  state.studyCompanion.rewards = (state.studyCompanion.rewards || []).filter((r) => r.id !== rewardId);
  saveState();
  renderCompanionRewards();
  showToast('Reward deleted.', 'info');
};

window.redeemRewardItem = function (rewardId) {
  const r = (state.studyCompanion.rewards || []).find((x) => x.id === rewardId);
  if (!r) return;
  const xp = state.studyCompanion.gamification?.xp || 0;
  if (xp < r.costXp) {
    showToast(`You need ${r.costXp} XP to redeem this reward (balance: ${xp} XP).`, 'warning');
    return;
  }
  state.studyCompanion.gamification.xp -= r.costXp;
  r.redeemedCount = (r.redeemedCount || 0) + 1;
  if (!Array.isArray(state.studyCompanion.redemptions)) state.studyCompanion.redemptions = [];
  state.studyCompanion.redemptions.unshift({ id: 'red_' + Date.now(), rewardId: r.id, name: r.name, costXp: r.costXp, redeemedAt: new Date().toISOString() });
  checkMilestoneBadges();
  saveState();
  if (typeof renderNavbar === 'function') renderNavbar();
  renderCompanionRewards();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 100, spread: 80, origin: { y: 0.5 } });
  showToast(`🎉 Claimed reward: "${r.name}"!`, 'success');
};

window.openCorrectActivityModal = function (timelineItemId = null) {
  document.getElementById('correctItemId').value = timelineItemId || '';
  const item = timelineItemId
    ? (state.studyCompanion.currentSession?.timeline || []).find((x) => x.id === timelineItemId)
    : state.aiMonitor.lastResult;

  document.getElementById('correctActivitySelect').value = item?.activity_type || 'READING';
  document.getElementById('correctSubjectInput').value = item?.subject || 'General Study';
  document.getElementById('correctTopicInput').value = item?.topic || 'Active Session';
  window.openModal('modalCorrectActivity');
};

window.saveActivityCorrection = function (event) {
  if (event) event.preventDefault();
  const id = document.getElementById('correctItemId')?.value;
  const newType = document.getElementById('correctActivitySelect')?.value || 'FOCUSED_STUDY';
  const newSubject = document.getElementById('correctSubjectInput')?.value.trim() || 'General Study';
  const newTopic = document.getElementById('correctTopicInput')?.value.trim() || 'Active Session';

  if (id) {
    const item = (state.studyCompanion.currentSession?.timeline || []).find((x) => x.id === id);
    if (item) Object.assign(item, { activity_type: newType, subject: newSubject, topic: newTopic, reason: 'Corrected by student' });
  } else if (state.aiMonitor.lastResult) {
    Object.assign(state.aiMonitor.lastResult, { activity_type: newType, subject: newSubject, topic: newTopic, reason: 'Corrected by student' });
    updateAiLiveClassificationUI(state.aiMonitor.lastResult);
  }

  const topicKey = newTopic.toLowerCase().trim();
  if (topicKey && !state.studyCompanion.topics[topicKey]) {
    state.studyCompanion.topics[topicKey] = {
      id: 'top_' + Date.now(), name: newTopic, subject: newSubject, state: 'STUDIED',
      studySeconds: 30, firstObserved: new Date().toISOString(), lastStudied: new Date().toISOString(),
    };
  }
  saveState();
  window.closeModal('modalCorrectActivity');
  renderCompanionTimeline();
  showToast('Activity classification corrected.', 'success');
};

// ================= VISION TEST DIAGNOSTICS =================
let testDiagnosticImageBase64 = null;

window.openVisionTestModal = function () {
  const dropZone = document.getElementById('visionTestDropZone');
  const fileInput = document.getElementById('visionTestFileInput');
  if (dropZone && fileInput) {
    dropZone.onclick = () => fileInput.click();
    fileInput.onchange = (e) => { if (e.target.files?.[0]) handleVisionTestFile(e.target.files[0]); };
    dropZone.ondragover = (e) => { e.preventDefault(); dropZone.classList.add('border-indigo-400'); };
    dropZone.ondragleave = () => dropZone.classList.remove('border-indigo-400');
    dropZone.ondrop = (e) => { e.preventDefault(); dropZone.classList.remove('border-indigo-400'); if (e.dataTransfer.files?.[0]) handleVisionTestFile(e.dataTransfer.files[0]); };
  }
  window.openModal('modalVisionTest');
};

function handleVisionTestFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const { targetW, targetH } = getDownscaledDimensions(img.width, img.height, 1024);
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.getContext('2d').drawImage(img, 0, 0, targetW, targetH);
      const jpeg = canvas.toDataURL('image/jpeg', 0.75);
      testDiagnosticImageBase64 = jpeg.replace(/^data:image\/jpeg;base64,/, '');
      const previewImg = document.getElementById('visionTestPreviewImg');
      if (previewImg) previewImg.src = jpeg;
      document.getElementById('visionTestPreviewWrapper')?.classList.remove('hidden');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

window.clearVisionTestImage = function () {
  testDiagnosticImageBase64 = null;
  document.getElementById('visionTestPreviewWrapper')?.classList.add('hidden');
  document.getElementById('visionTestResultCard')?.classList.add('hidden');
};

window.runVisionDiagnosticTest = async function () {
  if (!testDiagnosticImageBase64) {
    showToast('Please upload or paste an image first.', 'warning');
    return;
  }
  const btn = document.getElementById('btnRunVisionTest');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div><span>Inferring...</span>';
  }
  const startTime = performance.now();
  try {
    const res = await OllamaVisionService.classifyScreenFrame(testDiagnosticImageBase64);
    const elapsedMs = Math.round(performance.now() - startTime);
    document.getElementById('visionTestResultCard')?.classList.remove('hidden');
    document.getElementById('visionTestLatencyBadge').textContent = `Latency: ${elapsedMs} ms`;
    document.getElementById('visionTestActivityBadge').textContent = res.activity_type.replace(/_/g, ' ');
    document.getElementById('visionTestSubject').textContent = res.subject || 'General Study';
    document.getElementById('visionTestTopic').textContent = res.topic || 'Active Topic';
    document.getElementById('visionTestEngagement').textContent = res.engagement || 'ACTIVE';
    document.getElementById('visionTestConfidence').textContent = `${Math.round((res.confidence || 0.85) * 100)}%`;
    document.getElementById('visionTestEvidence').innerHTML = `<div>${(res.evidence || []).map((e) => `• ${escapeHtml(e)}`).join('<br/>')}</div>`;
  } catch (err) {
    showToast('Vision diagnostic failed: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="cpu" class="w-4 h-4"></i><span>Run Vision Classification with qwen3.5:0.8b</span>';
    }
    refreshIcons();
  }
};

window.exportStudyCompanionData = function () {
  const blob = new Blob([JSON.stringify({ studyCompanion: state.studyCompanion, version: '4.0', exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `study-companion-backup-${getTodayDateString()}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

window.clearStudyCompanionHistory = function () {
  if (!confirm('Clear AI Study Companion session history? Your courses and XP remain preserved.')) return;
  state.studyCompanion.sessions = [];
  state.studyCompanion.currentSession.timeline = [];
  state.studyCompanion.activeRecall.history = [];
  saveState();
  renderStudyCompanionHub();
  showToast('Companion history cleared.', 'info');
};
