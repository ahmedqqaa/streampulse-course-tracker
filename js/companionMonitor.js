/**
 * DeepStudy AI Study Companion & Captured-Screen Observation Engine
 * Camera-free: Focus %, PDF Dwell, and MemeFocus triggers are driven 100% by captured screen frames.
 */

window.handleHubStartScreenClick = function () {
  if (state.aiMonitor.isRunning) window.finishCompanionSession();
  else window.startCompanionScreenSession();
};

window.startCompanionScreenSession = async function () {
  document.getElementById('hubScreenCaptureAlert')?.classList.add('hidden');

  if (window.isSecureContext === false) {
    handleScreenCaptureException({
      name: 'SecurityError',
      message: `Screen capture is disallowed on insecure origins (${window.location.origin}). Open DeepStudy over HTTPS or localhost.`,
    });
    return;
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    const isFramed = window.self !== window.top;
    handleScreenCaptureException({
      name: 'NotSupportedError',
      message: isFramed
        ? 'Screen Capture API is blocked by an iframe permissions policy. Open DeepStudy in a new tab.'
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
    const isStudy = currentResult?.is_study_related === true;
    const idleTimeoutMs = 120000;
    const isStaticIdle = currentResult && isStudy && (now - (state.aiMonitor.lastScreenMovementAt || now)) >= idleTimeoutMs;

    if (isStaticIdle && currentResult.activity_type !== 'INACTIVE') {
      currentResult.activity_type = 'INACTIVE';
      currentResult.is_study_related = false;
      currentResult.reason = 'No screen activity detected for 2m — Idle';
      updateAiLiveClassificationUI(currentResult);

      if (typeof MemeFocusEngine !== 'undefined') {
        const cfg = MemeFocusEngine.getConfig();
        if (cfg.enabled && cfg.triggerOnInactive) {
          MemeFocusEngine.triggerDistraction({
            source: 'Captured Screen Idle Watchdog',
            reason: 'Captured screen has been completely idle for 2 minutes!',
            subject: getActiveCourse()?.title || currentResult.subject,
          });
        }
      }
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
    } else {
      state.aiMonitor.focusedSec += deltaSec;
      if (cur) {
        cur.focusedSec += deltaSec;
        if (effActivity === 'EDUCATIONAL_VIDEO') cur.educationalVideoSec = (cur.educationalVideoSec || 0) + deltaSec;
        else if (effActivity === 'PROBLEM_SOLVING') cur.problemSolvingSec = (cur.problemSolvingSec || 0) + deltaSec;
        else if (effActivity === 'NOTE_TAKING') cur.noteTakingSec = (cur.noteTakingSec || 0) + deltaSec;
        else if (effActivity === 'READING') cur.readingSec = (cur.readingSec || 0) + deltaSec;
      }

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

    const isFocusedTick = !!state.aiMonitor.lastResult && effIsStudy && !['DISTRACTION', 'BREAK', 'INACTIVE', 'UNKNOWN'].includes(effActivity);
    if (isFocusedTick && typeof updateCourseProgressBars === 'function') updateCourseProgressBars();

    if (state.aiMonitor.totalElapsedSec > 0 && Math.floor(state.aiMonitor.totalElapsedSec / 15) > Math.floor((state.aiMonitor.totalElapsedSec - deltaSec) / 15)) {
      saveState();
    }

    updateCompanionLiveMetricsDisplay();
  }, 1000);

  if (state.aiMonitor.sampleTimerId) clearInterval(state.aiMonitor.sampleTimerId);
  state.aiMonitor.sampleTimerId = setInterval(() => {
    if (state.aiMonitor.isRunning && !state.aiMonitor.isPaused) sampleCompanionScreenFrame(false);
  }, state.aiMonitor.intervalSeconds * 1000);

  setTimeout(() => sampleCompanionScreenFrame(true), 400);
  refreshIcons();
  showToast('Screen sharing active! DeepStudy Vision & MemeFocus monitoring your screen.', 'success');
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
      if (btnStartIcon) btnStartIcon.setAttribute('data-lucide', 'monitor');
    }
  }

  if (btnPause) btnPause.disabled = !active;
  if (btnCheck) btnCheck.disabled = !active;
  if (btnFinish) btnFinish.disabled = !active;
}

function handleScreenCaptureException(err) {
  const isFramed = window.self !== window.top;
  const errName = err.name || 'Error';
  const errMsg = err.message || '';
  const messages = {
    NotAllowedError: ['Permission Denied (NotAllowedError)', isFramed ? 'Open DeepStudy in a new tab.' : 'Screen selection was cancelled or denied.'],
    AbortError: ['Capture Aborted (AbortError)', 'The screen selection process was aborted.'],
    NotReadableError: ['Screen Source Not Readable', 'OS failed to capture the screen.'],
    NotFoundError: ['No Capture Source Found', 'No screen, window, or tab available to capture.'],
    SecurityError: ['HTTPS Connection Required', 'Modern browsers require HTTPS (port 3443) or localhost for screen capture.'],
  };
  const [title, detail] = messages[errName] || [`${errName}: Screen Capture Error`, errMsg || 'Unexpected screen capture error.'];
  const alertBox = document.getElementById('hubScreenCaptureAlert');
  if (alertBox) {
    alertBox.classList.remove('hidden');
    const t = document.getElementById('hubScreenCaptureAlertTitle');
    const d = document.getElementById('hubScreenCaptureAlertDetail');
    const r = document.getElementById('hubScreenCaptureAlertRaw');
    const btnNewTab = document.getElementById('btnOpenNewWindowCapture');
    if (t) t.textContent = title;
    if (d) d.textContent = detail;
    if (r) r.textContent = errMsg ? `Detail: [${errName}] ${errMsg}` : `[${errName}]`;
    if (btnNewTab) {
      btnNewTab.classList.toggle('hidden', errName !== 'SecurityError' && window.isSecureContext !== false);
      btnNewTab.href = `https://${window.location.hostname}:3443${window.location.pathname}${window.location.search}${window.location.hash}`;
    }
    refreshIcons();
  }
  showToast(`${title}: ${detail}`, 'error', 5500);
}

async function sampleCompanionScreenFrame(isImmediate = false) {
  const video = document.getElementById('companionCaptureVideo') || document.getElementById('aiMonitorVideo');
  const canvas = document.getElementById('companionCaptureCanvas') || document.getElementById('aiMonitorCanvas');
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

  [document.getElementById('hubPreviewCanvas'), document.getElementById('aiMonitorPreviewCanvas')].forEach((c) => {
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
    if (diffRatio >= 0.004) state.aiMonitor.lastScreenMovementAt = Date.now();
    shouldRunInference = diffRatio >= threshold || timeSinceAi >= heartbeatMs;
  } else if (shouldRunInference) {
    state.aiMonitor.lastScreenMovementAt = Date.now();
  }

  const targetCourse = state.courses.find((c) => c.id === state.aiMonitor?.targetCourseId) || getActiveCourse();

  if (!shouldRunInference && !isImmediate) {
    state.aiMonitor.skippedCount++;
    state.aiMonitor.staticFrameCount = (state.aiMonitor.staticFrameCount || 0) + 1;
    const pct = Math.round(diffRatio * 100);

    if (targetCourse?.type === COURSE_TYPES.PDF && diffRatio >= 0.008) {
      state.aiMonitor.prev32Grid = currentGrid;
      checkMonitorScreenForPdfProgress(canvas, state.aiMonitor.lastResult);
    }

    if (state.aiMonitor.staticFrameCount >= 3 && state.aiMonitor.lastResult?.activity_type === 'EDUCATIONAL_VIDEO') {
      state.aiMonitor.lastResult.activity_type = 'INACTIVE';
      state.aiMonitor.lastResult.is_study_related = false;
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

    if (classification.is_study_related && classification.topic && !['Ready', 'Active Session', 'Unverified'].includes(classification.topic)) {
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
    if (typeof renderCompanionTimeline === 'function') renderCompanionTimeline();

    if (classification.activity_type === 'EDUCATIONAL_VIDEO') checkMonitorScreenForVideoProgress(canvas);
    if (targetCourse?.type === COURSE_TYPES.PDF) checkMonitorScreenForPdfProgress(canvas, classification);

    if (typeof MemeFocusEngine !== 'undefined') {
      const cfg = MemeFocusEngine.getConfig();
      const isDistracted = classification.activity_type === 'DISTRACTION' ||
        classification.is_study_related === false ||
        (cfg.triggerOnInactive && classification.activity_type === 'INACTIVE');

      if (cfg.enabled && cfg.triggerOnAiDistraction) {
        if (isDistracted) {
          MemeFocusEngine.triggerDistraction({
            source: 'Captured Screen AI Monitor',
            reason: classification.reason || `Detected ${classification.topic || classification.activity_type}`,
            topic: classification.topic,
            subject: getActiveCourse()?.title || classification.subject,
          });
        } else if (!['INACTIVE', 'BREAK', 'UNKNOWN'].includes(classification.activity_type)) {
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

  setTxt('aiLiveTotalTime', formatSeconds(total));
  setTxt('aiLiveFocusedTime', formatSeconds(focused));
  setTxt('aiLiveIdleTime', formatSeconds(idle));
  setTxt('aiLiveEfficiencyScore', effPct === null ? '--%' : `${effPct}%`);
  const mBar = document.getElementById('aiLiveEfficiencyBar');
  if (mBar) mBar.style.width = `${effPct === null ? 0 : effPct}%`;
  setTxt('aiLiveEfficiencyLabel', effPct === null ? '--% Focus' : `${effPct}% Focus`);
}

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
  ['hubActivityBadge', 'aiLiveActivityBadge'].forEach((id, i) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = info.label;
      el.className = `${i === 0 ? 'px-3 py-1' : 'px-2.5 py-0.5'} rounded-full text-xs font-extrabold border ${info.color}`;
    }
  });

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('hubSubjectTag', result.subject || 'Unknown');
  setTxt('hubTopicTag', result.topic || 'Unverified');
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
  const hubEv = document.getElementById('hubEvidenceBox');
  const modEv = document.getElementById('aiLiveEvidenceBox');
  if (hubEv) hubEv.innerHTML = evidenceHtml;
  if (modEv) modEv.innerHTML = evidenceHtml;

  const isDistraction = result.activity_type === 'DISTRACTION' || result.is_study_related === false;
  const alertBox = document.getElementById('hubDistractionAlert');
  const alertText = document.getElementById('hubDistractionAlertText');
  if (alertBox) {
    alertBox.classList.toggle('hidden', !isDistraction);
    if (isDistraction && alertText) {
      alertText.textContent = result.reason || `Screen shows non-study content (${result.topic || result.activity_type}).`;
    }
  }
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
  if (state.aiMonitor.clockTimerId) { clearInterval(state.aiMonitor.clockTimerId); state.aiMonitor.clockTimerId = null; }
  if (state.aiMonitor.sampleTimerId) { clearInterval(state.aiMonitor.sampleTimerId); state.aiMonitor.sampleTimerId = null; }
  try { state.aiMonitor.stream?.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); state.aiMonitor.stream = null; } catch (e) {}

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

      const pagesRead = activeCourse?.type === COURSE_TYPES.PDF ? (state.aiMonitor.verifiedPagesSet?.size || 0) : 0;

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

  state.aiMonitor.focusedSec = 0;
  state.aiMonitor.totalElapsedSec = 0;
  state.aiMonitor.unknownSec = 0;
  state.aiMonitor.aiInferenceCount = 0;
  state.aiMonitor.pendingJumpPage = null;
  document.getElementById('hubConfirmJumpPill')?.classList.add('hidden');

  if (typeof MemeFocusEngine !== 'undefined') MemeFocusEngine.markFocused();

  setCompanionCaptureControlsUI(false);
  saveState();
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
  showToast(`Session recorded: ${formatDurationHuman(focusedSec)} studied (${effPct}% verified focus)!`, 'success');

  if (typeof window.switchCompanionSubTab === 'function') {
    window.switchCompanionSubTab('recall');
    setTimeout(() => window.generateRecallQuizForRecentTopics(), 400);
  }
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
