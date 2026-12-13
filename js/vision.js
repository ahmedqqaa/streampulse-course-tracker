/**
 * DeepStudy Ollama Local Vision Service & Video/PDF Screen Detection
 */

function compute32x32GrayscaleGrid(canvas) {
  try {
    const mini = document.createElement('canvas');
    mini.width = 32;
    mini.height = 32;
    const ctx = mini.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, 32, 32);
    const imgData = ctx.getImageData(0, 0, 32, 32).data;
    const grid = new Float32Array(1024);
    for (let i = 0, j = 0; i < imgData.length; i += 4, j++) {
      grid[j] = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
    }
    return grid;
  } catch (e) {
    return null;
  }
}

function calculateGridDifference(gridA, gridB) {
  if (!gridA || !gridB || gridA.length !== gridB.length) return 1.0;
  let sumDiff = 0;
  for (let i = 0; i < gridA.length; i++) {
    sumDiff += Math.abs(gridA[i] - gridB[i]);
  }
  return sumDiff / (gridA.length * 255);
}

function getDownscaledDimensions(origW, origH, maxDim = 1024) {
  let targetW = origW;
  let targetH = origH;
  if (origW >= origH && origW > maxDim) {
    targetW = maxDim;
    targetH = Math.round((origH * maxDim) / origW);
  } else if (origH > origW && origH > maxDim) {
    targetH = maxDim;
    targetW = Math.round((origW * maxDim) / origH);
  }
  if (targetW % 2 !== 0) targetW--;
  if (targetH % 2 !== 0) targetH--;
  return { targetW: Math.max(2, targetW), targetH: Math.max(2, targetH) };
}

function safeParseOllamaJSON(str, fallback = {}) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch (e) {
    const match = str.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (e2) {}
    }
    const lastBrace = str.lastIndexOf('}');
    if (lastBrace !== -1) {
      const candidate = str.slice(0, lastBrace + 1);
      try {
        return JSON.parse(candidate);
      } catch (e3) {
        try {
          return JSON.parse(candidate + ']}');
        } catch (e4) {}
      }
    }
    return fallback;
  }
}

async function postOllamaChat(payload) {
  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return await res.json();
  } catch (e) {
    console.warn('Proxy /api/ai/chat unreachable, trying direct Ollama:', e.message);
  }

  const directRes = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!directRes.ok) throw new Error(`Ollama direct error: HTTP ${directRes.status}`);
  return await directRes.json();
}

const OllamaVisionService = {
  modelName: 'qwen3.5:0.8b',
  isOllamaAvailable: false,
  statusCheckError: null,

  async checkStatus() {
    try {
      const res = await fetch('/api/ai/status', { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        this.isOllamaAvailable = !!data.available;
        this.statusCheckError = data.error || null;
        this.updateStatusUI(data);
        return data;
      }
    } catch (e) {
      try {
        const directRes = await fetch('http://127.0.0.1:11434/api/tags', { method: 'GET' });
        if (directRes.ok) {
          const directData = await directRes.json();
          const models = (directData.models || []).map((m) => m.name || m.model);
          const hasQwen = models.some((m) => m.includes('qwen3.5:0.8b') || m.includes('qwen-vision'));
          const info = { available: true, targetModelFound: hasQwen, recommendedModel: 'qwen3.5:0.8b', models };
          this.isOllamaAvailable = true;
          this.statusCheckError = null;
          this.updateStatusUI(info);
          return info;
        }
      } catch (err) {
        this.isOllamaAvailable = false;
        this.statusCheckError = err.message;
        this.updateStatusUI({ available: false, error: err.message });
      }
    }
    return { available: false, error: this.statusCheckError };
  },

  updateStatusUI(info) {
    const badge = document.getElementById('ollamaStatusBadge');
    const dot = document.getElementById('ollamaStatusDot');
    const text = document.getElementById('ollamaStatusText');
    const remoteNotice = document.getElementById('aiRemoteNotice');
    const hubDot = document.getElementById('hubOllamaStatusDot');
    const hubText = document.getElementById('hubOllamaStatusText');

    const isRemote = window.location.hostname && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
    remoteNotice?.classList.toggle('hidden', !isRemote);

    if (hubDot && hubText) {
      hubDot.className = info.available ? 'w-2.5 h-2.5 rounded-full bg-emerald-400' : 'w-2.5 h-2.5 rounded-full bg-rose-400 animate-pulse';
      hubText.className = info.available ? 'text-emerald-300' : 'text-rose-400';
      hubText.textContent = info.available ? (info.targetModelFound ? 'qwen3.5:0.8b Ready' : 'Ollama Ready') : 'Ollama Offline';
    }

    if (!badge || !dot || !text) return;
    if (info.available) {
      dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
      text.className = 'text-emerald-300';
      text.textContent = info.targetModelFound ? 'Ollama: qwen3.5:0.8b Ready' : 'Ollama: Connected';
      badge.className = 'flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs font-mono shrink-0';
    } else {
      dot.className = 'w-2 h-2 rounded-full bg-rose-400 animate-pulse';
      text.className = 'text-rose-300';
      text.textContent = 'Ollama Offline (127.0.0.1:11434)';
      badge.className = 'flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs font-mono shrink-0';
    }
  },

  async classifyScreenFrame(base64Jpeg, activeCourse = null) {
    const courseHint = activeCourse
      ? activeCourse.type === COURSE_TYPES.PDF
        ? ` The student is tracking a PDF/book titled "${activeCourse.title}" (${activeCourse.totalPages || '?'} pages, last recorded at page ${activeCourse.currentPage || 0}). If a PDF reader, document, textbook, or page toolbar is visible (e.g. "14 / 85", "Page 14 of 85", or page number footer/header), extract page_number and total_pages.`
        : activeCourse.type === COURSE_TYPES.GENERAL
        ? ` The student is studying "${activeCourse.title}" (General Study).`
        : ` The student is tracking video course "${activeCourse.title}".`
      : '';

    const payload = {
      model: this.modelName,
      think: false,
      stream: false,
      format: {
        type: 'object',
        properties: {
          activity_type: {
            type: 'string',
            enum: ['READING', 'FOCUSED_STUDY', 'EDUCATIONAL_VIDEO', 'NOTE_TAKING', 'PROBLEM_SOLVING', 'DISTRACTION', 'BREAK', 'INACTIVE', 'UNKNOWN'],
          },
          subject: { type: 'string' },
          topic: { type: 'string' },
          is_study_related: { type: 'boolean' },
          engagement: { type: 'string', enum: ['ACTIVE', 'PASSIVE', 'UNKNOWN'] },
          confidence: { type: 'number' },
          page_number: { type: 'integer' },
          total_pages: { type: 'integer' },
          evidence: { type: 'array', items: { type: 'string' } },
          reason: { type: 'string' },
        },
        required: ['activity_type', 'subject', 'topic', 'is_study_related', 'engagement', 'confidence', 'evidence', 'reason'],
      },
      options: { temperature: 0.1, num_ctx: 2048, num_predict: 256 },
      messages: [
        {
          role: 'system',
          content:
            'You are a strict, skeptical visual study-activity classifier. Analyze ONLY what is clearly visible on screen right now. Classify PDF readers, textbooks, research papers, documentation, and technical books as activity_type: "READING" (or "FOCUSED_STUDY"), is_study_related: true. Classify coding, math, spreadsheet exercises, or problem sets as "PROBLEM_SOLVING", is_study_related: true. Classify active Obsidian/Notion/handwritten note-taking as "NOTE_TAKING", is_study_related: true. Classify VLC/YouTube playing an educational lecture as "EDUCATIONAL_VIDEO", is_study_related: true. Classify social media, YouTube homepages/shorts/entertainment, gaming, messaging, shopping, or unrelated browsing as "DISTRACTION", is_study_related: false. Classify blank desktops, lock screens, idle screens, or the DeepStudy / Study Companion / Study Tracker app itself as "INACTIVE", is_study_related: false. If unsure what is on screen, use "UNKNOWN", is_study_related: false. Only set page_number if an explicit toolbar page fraction like "14 / 85" is clearly legible; otherwise set page_number: 0.' + courseHint + ' Return valid JSON matching schema.',
        },
        {
          role: 'user',
          content: 'Classify this screen activity, identify the academic subject, specific topic, visible page number if any, and list concrete visual evidence.',
          images: [base64Jpeg],
        },
      ],
    };

    const responseData = await postOllamaChat(payload);
    return this.parseOllamaResponse(responseData);
  },

  parseOllamaResponse(raw) {
    if (!raw) throw new Error('Empty response from Ollama');
    const msgContent = raw.message?.content || raw.response || '';
    if (!msgContent) throw new Error('No content in Ollama message');

    const parsed = safeParseOllamaJSON(msgContent, null);
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON received from Ollama');

    const validActivities = ['READING', 'FOCUSED_STUDY', 'EDUCATIONAL_VIDEO', 'NOTE_TAKING', 'PROBLEM_SOLVING', 'DISTRACTION', 'BREAK', 'INACTIVE', 'UNKNOWN'];
    let activity = String(parsed.activity_type || 'UNKNOWN').toUpperCase();
    if (!validActivities.includes(activity)) {
      activity = parsed.is_study_related ? 'FOCUSED_STUDY' : 'UNKNOWN';
    }

    let subject = String(parsed.subject || 'Unknown').trim();
    let topic = String(parsed.topic || 'Unverified').trim();
    let isStudy = typeof parsed.is_study_related === 'boolean' ? parsed.is_study_related : false;
    const reason = String(parsed.reason || '').trim();
    const evidence = Array.isArray(parsed.evidence) ? parsed.evidence : [String(parsed.evidence || 'Visual analysis')];
    const combinedContext = `${subject} ${topic} ${reason} ${evidence.join(' ')}`.toLowerCase();

    // Self-screen check: viewing DeepStudy's own tracker UI is not active studying
    const trackerSelfCues = ['deepstudy', 'streampulse', 'study companion', 'ai study monitor', 'memefocus', 'active course progress'];
    if (trackerSelfCues.some((kw) => combinedContext.includes(kw))) {
      activity = 'INACTIVE';
      isStudy = false;
    }

    if (['DISTRACTION', 'BREAK', 'INACTIVE', 'UNKNOWN'].includes(activity)) {
      isStudy = false;
    }

    const cleanTitle = (str) =>
      str
        .replace(/\s*-\s*VLC media player/gi, '')
        .replace(/\.(mp4|mkv|avi|mov|wmv|flv|webm|pdf)\b/gi, '')
        .replace(/[_\-]+/g, ' ')
        .trim();

    if (topic.toLowerCase().includes('vlc') || /\.(mp4|mkv|avi|webm|pdf)/i.test(topic)) {
      topic = cleanTitle(topic) || 'Active Material';
    }
    if (subject.toLowerCase().includes('vlc') || /\.(mp4|mkv|avi|webm|pdf)/i.test(subject)) {
      subject = cleanTitle(subject) || 'Study Material';
    }

    const rawPage = parseInt(parsed.page_number || '0', 10);
    const rawTotalPages = parseInt(parsed.total_pages || '0', 10);

    return {
      activity_type: activity,
      subject,
      topic,
      is_study_related: isStudy,
      engagement: ['ACTIVE', 'PASSIVE', 'UNKNOWN'].includes(parsed.engagement) ? parsed.engagement : 'UNKNOWN',
      confidence: typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : 0.5,
      page_number: !isNaN(rawPage) && rawPage > 0 ? rawPage : 0,
      total_pages: !isNaN(rawTotalPages) && rawTotalPages > 0 ? rawTotalPages : 0,
      evidence,
      reason,
    };
  },

  async generateRecallQuestions(topicsList) {
    const topicsStr = Array.isArray(topicsList) && topicsList.length > 0 ? topicsList.slice(0, 5).join(', ') : 'General Concepts';
    const payload = {
      model: this.modelName,
      think: false,
      stream: false,
      format: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                topic: { type: 'string' },
                question: { type: 'string' },
                keyPoints: { type: 'array', items: { type: 'string' } },
              },
              required: ['id', 'topic', 'question', 'keyPoints'],
            },
          },
        },
        required: ['title', 'questions'],
      },
      options: { temperature: 0.2, num_ctx: 2048, num_predict: 512 },
      messages: [
        { role: 'system', content: 'You are an academic examiner. Generate exactly 3 short active recall questions testing core concepts and definitions of the provided study topics. Return valid JSON matching schema.' },
        { role: 'user', content: `Generate 3 active recall questions based on these topics: ${topicsStr}` },
      ],
    };

    const responseData = await postOllamaChat(payload);
    const content = responseData.message?.content || responseData.response || '{}';
    return safeParseOllamaJSON(content, {
      title: 'Active Recall Verification',
      questions: [
        { id: 'q1', topic: topicsList[0] || 'Core Concept', question: `Explain the fundamental principles of ${topicsList[0] || 'this topic'} in your own words.`, keyPoints: ['Core definition', 'Mechanism'] },
        { id: 'q2', topic: topicsList[1] || 'Key Mechanism', question: `What are the practical applications or examples of ${topicsList[1] || topicsList[0] || 'this concept'}?`, keyPoints: ['Application', 'Context'] },
        { id: 'q3', topic: topicsList[2] || 'Analysis', question: `What are common errors or misconceptions related to ${topicsList[2] || topicsList[0] || 'this topic'}?`, keyPoints: ['Distinction', 'Analysis'] },
      ],
    });
  },

  async evaluateRecallAnswers(qaList) {
    const payload = {
      model: this.modelName,
      think: false,
      stream: false,
      format: {
        type: 'object',
        properties: {
          overallScore: { type: 'number' },
          summaryFeedback: { type: 'string' },
          evaluations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                questionId: { type: 'string' },
                score: { type: 'number' },
                feedback: { type: 'string' },
                missingConcepts: { type: 'array', items: { type: 'string' } },
              },
              required: ['questionId', 'score', 'feedback', 'missingConcepts'],
            },
          },
        },
        required: ['overallScore', 'summaryFeedback', 'evaluations'],
      },
      options: { temperature: 0.1, num_ctx: 2048, num_predict: 512 },
      messages: [
        { role: 'system', content: 'You are an objective academic evaluator. Score the student answers from 0 to 100 based on core conceptual accuracy. Return valid JSON matching schema.' },
        { role: 'user', content: `Evaluate these student recall answers:\n${JSON.stringify(qaList, null, 2)}` },
      ],
    };

    const responseData = await postOllamaChat(payload);
    const content = responseData.message?.content || responseData.response || '{}';
    return safeParseOllamaJSON(content, {
      overallScore: 75,
      summaryFeedback: 'Good effort demonstrating understanding of the core concepts.',
      evaluations: qaList.map((q) => ({
        questionId: q.questionId,
        score: q.studentAnswer && q.studentAnswer.length > 10 ? 80 : 60,
        feedback: 'Demonstrated grasp of basic principles.',
        missingConcepts: [],
      })),
    });
  },
};

/**
 * Checks captured screen frame for an active video player when tracking a Video Course.
 */
async function checkMonitorScreenForVideoProgress(canvas) {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return;
  if (state.aiMonitor?.lastResult && state.aiMonitor.lastResult.activity_type !== 'EDUCATIONAL_VIDEO') return;

  const activeCourse = state.courses.find((c) => c.id === state.aiMonitor?.targetCourseId) || getActiveCourse();
  if (!activeCourse || activeCourse.type !== COURSE_TYPES.VIDEO) return;

  try {
    const natW = canvas.width;
    const natH = canvas.height;
    const vlcH = Math.floor(natH * 0.18);
    const vlcY = natH - vlcH;
    const vlcW = Math.floor(natW * 0.50);

    const lum = getRegionAverageLuminance(canvas, 0, vlcY, vlcW, vlcH);
    if (lum > 135) return;

    const processedUrl = preprocessImageRegion(canvas, 0, vlcY, vlcW, vlcH, 3.2, 'binary');
    let ocrRes = await recognizeCropWithOcr(processedUrl);

    if (!ocrRes || !ocrRes.currentTimestamp || ocrRes.isSpreadsheet) {
      const bottomLum = getRegionAverageLuminance(canvas, 0, vlcY, natW, vlcH);
      if (bottomLum <= 135) {
        const fullBottomUrl = preprocessImageRegion(canvas, 0, vlcY, natW, vlcH, 3.0, 'binary');
        ocrRes = await recognizeCropWithOcr(fullBottomUrl);
      }
    }

    if (ocrRes && ocrRes.currentTimestamp && !ocrRes.isSpreadsheet) {
      const detectedSec = parseTimestamp(ocrRes.currentTimestamp);
      if (detectedSec <= 0) return;

      const currentSec = activeCourse.currentProgressSeconds || 0;
      const maxDuration = activeCourse.totalDurationSeconds || 86400;
      if (detectedSec > maxDuration + 60) return;
      if (detectedSec <= currentSec) return;
      if (detectedSec - currentSec > 3600) return;

      activeCourse.currentProgressSeconds = Math.min(maxDuration, detectedSec);
      activeCourse.lastUpdated = new Date().toISOString();

      if (Array.isArray(activeCourse.tasks)) {
        activeCourse.tasks.forEach((task) => {
          if (task.timestampSeconds <= detectedSec && !task.completed) {
            task.completed = true;
            task.completedAt = new Date().toISOString();
          }
        });
      }

      if (typeof updateCourseProgressBars === 'function') updateCourseProgressBars();
      if (typeof renderActiveCourse === 'function') renderActiveCourse();
      saveState();
    }
  } catch (err) {}
}

/**
 * Applies a confirmed PDF page bookmark update, auto-completes milestones up to that page,
 * and updates Hub UI without fabricating pagesRead.
 */
function applyConfirmedPdfPage(activeCourse, newPage, showToastMsg = true) {
  if (!activeCourse || activeCourse.type !== COURSE_TYPES.PDF) return;
  const maxPages = Math.max(1, activeCourse.totalPages || 5000);
  const clamped = Math.min(maxPages, Math.max(1, newPage));
  const changed = activeCourse.currentPage !== clamped;

  activeCourse.currentPage = clamped;
  activeCourse.lastUpdated = new Date().toISOString();

  let completedNewChapter = false;
  if (Array.isArray(activeCourse.tasks)) {
    activeCourse.tasks.forEach((task) => {
      if (task.pageNumber > 0 && task.pageNumber <= clamped && !task.completed) {
        task.completed = true;
        task.completedAt = new Date().toISOString();
        completedNewChapter = true;
      }
    });
  }

  // Track active dwell state for the current page (only pages >= 10s count as "pages done")
  if (!state.aiMonitor.currentPageDwell || state.aiMonitor.currentPageDwell.page !== clamped) {
    state.aiMonitor.currentPageDwell = { page: clamped, verifiedSec: 0 };
  }

  state.aiMonitor.latestDetectedPage = clamped;
  const livePagePill = document.getElementById('hubLiveDetectedPagePill');
  if (livePagePill) {
    livePagePill.textContent = `📄 Page ${clamped} / ${maxPages}`;
    livePagePill.classList.remove('hidden');
  }

  if (typeof updateCourseProgressBars === 'function') updateCourseProgressBars();
  if (typeof renderActiveCourse === 'function') renderActiveCourse();
  saveState();

  if (showToastMsg && changed) {
    const pct = Math.round((clamped / maxPages) * 100);
    showToast(`📄 ${activeCourse.title}: Page ${clamped}/${maxPages} (${pct}%)${completedNewChapter ? ' • Milestone completed!' : ''}`, 'success');
  }
}

window.confirmPendingPdfJump = function () {
  const pending = state.aiMonitor?.pendingJumpPage;
  const activeCourse = state.courses.find((c) => c.id === state.aiMonitor?.targetCourseId) || getActiveCourse();
  document.getElementById('hubConfirmJumpPill')?.classList.add('hidden');
  if (!pending || !activeCourse) return;
  state.aiMonitor.pendingJumpPage = null;
  state.aiMonitor.pdfPageHistory = [pending, pending];
  applyConfirmedPdfPage(activeCourse, pending, true);
};

/**
 * Automatically detects the visible PDF page number from narrow viewer chrome strips
 * (or user-pinned OCR region) using adaptive light/dark Tesseract OCR with 2-frame
 * stability confirmation. Never trusts raw LLM guesses to mutate page numbers.
 */
async function checkMonitorScreenForPdfProgress(canvas, classification = null) {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return;

  const activeCourse = state.courses.find((c) => c.id === state.aiMonitor?.targetCourseId) || getActiveCourse();
  if (!activeCourse || activeCourse.type !== COURSE_TYPES.PDF) return;
  if (classification && (classification.activity_type === 'DISTRACTION' || classification.is_study_related === false)) return;

  const maxPages = Math.max(1, activeCourse.totalPages || 5000);
  const currentPage = activeCourse.currentPage || 0;
  let detectedPage = null;
  let highConfidence = false;

  try {
    const natW = canvas.width;
    const natH = canvas.height;
    const pinned = state.aiMonitor?.pdfOcrRegion;
    const strips = pinned
      ? [{
          x: Math.max(0, Math.floor(pinned.x * natW)),
          y: Math.max(0, Math.floor(pinned.y * natH)),
          w: Math.max(20, Math.floor(pinned.w * natW)),
          h: Math.max(14, Math.floor(pinned.h * natH)),
        }]
      : [
          { x: 0, y: 0, w: natW, h: Math.max(18, Math.floor(natH * 0.09)) },
          { x: 0, y: Math.max(0, natH - Math.max(18, Math.floor(natH * 0.08))), w: natW, h: Math.max(18, Math.floor(natH * 0.08)) },
        ];

    for (const s of strips) {
      const lum = getRegionAverageLuminance(canvas, s.x, s.y, s.w, s.h);
      const modeOrder = lum < 120 ? ['invert_contrast', 'contrast'] : ['contrast', 'invert_contrast'];

      for (const mode of modeOrder) {
        const processedUrl = preprocessImageRegion(canvas, s.x, s.y, s.w, s.h, 3.5, mode);
        const ocrData = await fetch('/api/ai/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: processedUrl, mode: 'pdf', expectedTotalPages: maxPages }),
        }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

        if (ocrData && ocrData.success && ocrData.pageNumber >= 1 && ocrData.pageNumber <= maxPages) {
          detectedPage = ocrData.pageNumber;
          if (ocrData.confidence === 'high' && ocrData.totalPages === maxPages) {
            highConfidence = true;
            break;
          }
        }
      }
      if (highConfidence) break;
    }

    if (!detectedPage || detectedPage < 1 || detectedPage > maxPages) return;

    // 2-frame stability check: never mutate currentPage on a single noisy OCR read
    if (!Array.isArray(state.aiMonitor.pdfPageHistory)) state.aiMonitor.pdfPageHistory = [];
    state.aiMonitor.pdfPageHistory.push(detectedPage);
    if (state.aiMonitor.pdfPageHistory.length > 2) state.aiMonitor.pdfPageHistory.shift();

    const [prevRead, curRead] = state.aiMonitor.pdfPageHistory;
    if (state.aiMonitor.pdfPageHistory.length < 2 || prevRead !== curRead) {
      return;
    }

    // Confirmed by 2 consecutive frames
    if (detectedPage === currentPage) {
      document.getElementById('hubConfirmJumpPill')?.classList.add('hidden');
      if (!state.aiMonitor.currentPageDwell || state.aiMonitor.currentPageDwell.page !== detectedPage) {
        state.aiMonitor.currentPageDwell = { page: detectedPage, verifiedSec: 0 };
      }
      return;
    }

    const jumpDistance = currentPage > 0 ? Math.abs(detectedPage - currentPage) : 0;
    // Large jump (> 5 pages) when already tracking a page -> ask user to confirm instead of auto-corrupting
    if (currentPage > 0 && jumpDistance > 5) {
      state.aiMonitor.pendingJumpPage = detectedPage;
      const jumpBtn = document.getElementById('hubConfirmJumpPill');
      if (jumpBtn) {
        jumpBtn.textContent = `Jump to p. ${detectedPage}?`;
        jumpBtn.classList.remove('hidden');
      }
      return;
    }

    state.aiMonitor.pendingJumpPage = null;
    document.getElementById('hubConfirmJumpPill')?.classList.add('hidden');
    applyConfirmedPdfPage(activeCourse, detectedPage, true);
  } catch (err) {}
}
