/**
 * DeepStudy Screenshot Uploader, Interactive Cropper & Progress Verification
 */

window.openScreenshotModal = function () {
  const select = document.getElementById('scanCourseSelect');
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

  resetScanModalUI();
  window.openModal('modalScreenshot');
};

function resetScanModalUI() {
  const activeCourse = getActiveCourse();
  const isPdf = activeCourse?.type === COURSE_TYPES.PDF;
  const currentSec = activeCourse?.currentProgressSeconds || 0;
  const currentPage = activeCourse?.currentPage || 0;

  state.scan = {
    file: null,
    dataUrl: '',
    detectedTimestamp: isPdf ? String(currentPage) : formatSeconds(currentSec),
    detectedSeconds: currentSec,
    detectedPage: currentPage,
    targetCourseId: activeCourse?.id || state.activeCourseId,
    deltaSeconds: 0,
    sessionNote: '',
  };

  document.getElementById('dropzoneEmptyState')?.classList.remove('hidden');
  document.getElementById('dropzonePreviewState')?.classList.add('hidden');
  const previewImg = document.getElementById('previewImage');
  if (previewImg) previewImg.src = '';
  document.getElementById('scannerLaser')?.classList.add('hidden');
  document.getElementById('scanningStatusCard')?.classList.add('hidden');

  const tsLabel = document.getElementById('scanTimestampLabel');
  if (tsLabel) tsLabel.textContent = isPdf ? 'Detected Page Number' : 'Detected Timestamp (HH:MM:SS)';

  const timeInput = document.getElementById('scanCurrentTimestamp');
  if (timeInput) {
    timeInput.placeholder = isPdf ? 'e.g. 42' : '04:15:20';
    timeInput.value = isPdf ? String(currentPage) : formatSeconds(currentSec);
  }
  const noteInput = document.getElementById('scanSessionNote');
  if (noteInput) noteInput.value = '';

  const cropBox = document.getElementById('cropSelectionBox');
  if (cropBox) {
    cropBox.classList.add('hidden');
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
  }
  document.getElementById('btnClearCropSelection')?.classList.add('hidden');
  updateScanDeltaPreview();
}

async function handleScreenshotFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  state.scan.file = file;

  const reader = new FileReader();
  reader.onload = async (e) => {
    state.scan.dataUrl = e.target.result;
    const previewImg = document.getElementById('previewImage');
    const laser = document.getElementById('scannerLaser');
    const statusText = document.getElementById('scanningStatusText');
    const methodBadge = document.getElementById('scanMethodBadge');
    const playerPill = document.getElementById('playerTypeDetectedPill');

    if (previewImg) previewImg.src = e.target.result;
    document.getElementById('dropzoneEmptyState')?.classList.add('hidden');
    document.getElementById('dropzonePreviewState')?.classList.remove('hidden');
    laser?.classList.remove('hidden');
    document.getElementById('scanningStatusCard')?.classList.remove('hidden');
    document.getElementById('pinpointHint')?.classList.remove('hidden');

    const targetCourse = state.courses.find((c) => c.id === state.scan.targetCourseId) || getActiveCourse();
    const isPdf = targetCourse?.type === COURSE_TYPES.PDF;

    try {
      if (isPdf) {
        if (statusText) statusText.textContent = 'Scanning PDF reader screenshot for page indicator (e.g. Page 42 / 350)...';
        if (methodBadge) {
          methodBadge.textContent = 'PDF OCR';
          methodBadge.className = 'px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30';
        }
        const detectedPage = await analyzePdfScreenshot(previewImg, e.target.result, targetCourse?.totalPages || 5000);
        if (detectedPage) {
          state.scan.detectedPage = detectedPage;
          const timeInput = document.getElementById('scanCurrentTimestamp');
          if (timeInput) timeInput.value = String(detectedPage);
          if (statusText) statusText.textContent = `Page ${detectedPage} detected! Confirm or adjust below.`;
        } else if (statusText) {
          statusText.textContent = 'Could not auto-detect page number. Enter your current page below or drag a box over the PDF page bar.';
        }
        updateScanDeltaPreview();
        return;
      }

      if (statusText) statusText.textContent = 'Scanning video player toolbar with Real OCR (spreadsheets excluded)...';
      if (methodBadge) {
        methodBadge.textContent = 'Real OCR';
        methodBadge.className = 'px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
      }

      let detectedTime = await analyzeLocalCanvas(previewImg);

      if (!detectedTime) {
        if (!OllamaVisionService.isOllamaAvailable) await OllamaVisionService.checkStatus().catch(() => {});
        if (OllamaVisionService.isOllamaAvailable) {
          if (statusText) statusText.textContent = 'Searching for player with Ollama Vision...';
          if (methodBadge) {
            methodBadge.textContent = 'Ollama Vision';
            methodBadge.className = 'px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
          }
          const bottomUrl = extractImageRegionDataUrl(previewImg, 0, 0.75, 1.0, 0.25);
          if (bottomUrl) detectedTime = await analyzeWithOllamaVision(bottomUrl, { isCrop: true });
          if (!detectedTime) detectedTime = await analyzeWithOllamaVision(e.target.result);

          if (detectedTime && playerPill) {
            playerPill.textContent = '✨ Ollama Vision Matched';
            playerPill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
            playerPill.classList.remove('hidden');
          }
        }
      }

      const apiKey = state.settings.geminiApiKey?.trim();
      if (!detectedTime && apiKey) {
        if (statusText) statusText.textContent = 'Analyzing screenshot with Gemini Vision AI...';
        detectedTime = await analyzeWithGeminiAPI(e.target.result, apiKey);
      }

      if (detectedTime) {
        state.scan.detectedTimestamp = detectedTime;
        state.scan.detectedSeconds = parseTimestamp(detectedTime);
        const timeInput = document.getElementById('scanCurrentTimestamp');
        if (timeInput) timeInput.value = detectedTime;
        if (statusText) statusText.textContent = `Timestamp found: ${detectedTime}! Confirm or edit below.`;
      } else if (statusText) {
        statusText.textContent = 'Drag a box over your VLC/YouTube player toolbar to isolate it!';
      }

      updateScanDeltaPreview();
    } catch (err) {
      console.error('Scan error:', err);
      if (statusText) statusText.textContent = 'Ready! Enter your progress from the screenshot below:';
    } finally {
      laser?.classList.add('hidden');
    }
  };
  reader.readAsDataURL(file);
}

async function analyzePdfScreenshot(imgElement, dataUrl, maxPages = 5000) {
  try {
    if (!imgElement.naturalWidth) await new Promise((r) => setTimeout(r, 200));
    const natW = imgElement.naturalWidth || 1920;
    const natH = imgElement.naturalHeight || 1080;

    const regions = [
      { x: 0, y: 0, w: natW, h: Math.max(20, Math.floor(natH * 0.12)) },
      { x: 0, y: natH - Math.max(20, Math.floor(natH * 0.12)), w: natW, h: Math.max(20, Math.floor(natH * 0.12)) },
    ];
    for (const r of regions) {
      const lum = getRegionAverageLuminance(imgElement, r.x, r.y, r.w, r.h);
      const mode = lum < 120 ? 'invert_contrast' : 'contrast';
      const url = preprocessImageRegion(imgElement, r.x, r.y, r.w, r.h, 3.0, mode);
      const res = await fetch('/api/ai/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: url, mode: 'pdf', expectedTotalPages: maxPages }),
      }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (res?.pageNumber >= 1 && res.pageNumber <= maxPages) return res.pageNumber;
      if (res?.text) {
        const p = extractPageNumberFromText(res.text, maxPages);
        if (p) return p;
      }
    }

    if (OllamaVisionService.isOllamaAvailable) {
      const base64Image = await downscaleBase64Image(dataUrl, 1280, 0.85);
      const payload = {
        model: 'qwen3.5:0.8b',
        think: false,
        stream: false,
        options: { temperature: 0.1, num_ctx: 2048, num_predict: 128 },
        messages: [
          { role: 'system', content: 'Read the current page number from this PDF screenshot toolbar. Return JSON: {"currentPage": number}' },
          { role: 'user', content: 'What page number is currently open?', images: [base64Image] },
        ],
      };
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      const content = res?.message?.content || res?.response || '';
      const pMatch = content.match(/"currentPage"\s*:\s*(\d+)/i);
      if (pMatch) {
        const p = parseInt(pMatch[1], 10);
        if (p >= 1 && p <= maxPages) return p;
      }
    }
  } catch (e) {}
  return null;
}

async function analyzeWithGeminiAPI(dataUrl, apiKey) {
  const pureBase64 = dataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
  const model = state.settings.geminiModel || 'gemini-1.5-flash';
  const prompt = 'Extract ONLY from the video player playback toolbar: {"currentTimestamp": "HH:MM:SS", "totalDuration": "HH:MM:SS", "videoTitle": "string"}';

  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: pureBase64 } }] }],
      generationConfig: { response_mime_type: 'application/json' },
    }),
  });
  if (!resp.ok) throw new Error('Gemini API call failed');
  const res = await resp.json();
  const text = res.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;
  return JSON.parse(text.replace(/```json/g, '').replace(/```/g, '').trim()).currentTimestamp || null;
}

async function analyzeWithOllamaVision(dataUrl, opts = {}) {
  try {
    const isCrop = !!opts.isCrop;
    const base64Image = isCrop
      ? dataUrl.replace(/^data:image\/[a-z]+;base64,/, '')
      : await downscaleBase64Image(dataUrl, 1280, 0.90);

    const payload = {
      model: 'qwen3.5:0.8b',
      think: false,
      stream: false,
      options: { temperature: 0.1, num_ctx: 2048, num_predict: 256 },
      messages: [
        {
          role: 'system',
          content: isCrop
            ? 'Read the playback timestamp shown in this video player toolbar crop. Return JSON: {"currentTimestamp": "HH:MM:SS"}'
            : 'Locate ONLY the video player playback slider elapsed time and total duration. Return JSON: {"currentTimestamp": "HH:MM:SS", "totalDuration": "HH:MM:SS"}',
        },
        { role: 'user', content: 'Extract the video player playback timestamp.', images: [base64Image] },
      ],
    };

    const data = await postOllamaChat(payload).catch(() => null);
    if (data) {
      const content = data.message?.content || data.response || data.message?.thinking || '';
      const { currentTimestamp, totalDuration } = extractTimestampsFromAiResponse(content);
      if (totalDuration) state.scan.detectedTotalDuration = totalDuration;
      if (currentTimestamp) {
        const sec = parseTimestamp(currentTimestamp);
        return sec > 0 ? formatSeconds(sec) : currentTimestamp;
      }
    }
  } catch (err) {}
  return null;
}

async function analyzeLocalCanvas(imgElement, pinpointCoord = null) {
  if (!imgElement.naturalWidth) await new Promise((r) => setTimeout(r, 250));
  const naturalW = imgElement.naturalWidth || 1920;
  const naturalH = imgElement.naturalHeight || 1080;
  const playerPill = document.getElementById('playerTypeDetectedPill');
  document.getElementById('pinpointHint')?.classList.remove('hidden');

  try {
    if (pinpointCoord) {
      const boxW = Math.min(pinpointCoord.width || Math.max(380, Math.round(naturalW * 0.22)), naturalW);
      const boxH = Math.min(pinpointCoord.height || Math.max(90, Math.round(naturalH * 0.10)), naturalH);
      const startX = Math.max(0, Math.min(naturalW - boxW, Math.round(pinpointCoord.x - boxW / 2)));
      const startY = Math.max(0, Math.min(naturalH - boxH, Math.round(pinpointCoord.y - boxH / 2)));

      for (const mode of ['binary', 'contrast']) {
        const processedUrl = preprocessImageRegion(imgElement, startX, startY, boxW, boxH, 3.2, mode);
        const ocrRes = await recognizeCropWithOcr(processedUrl);
        if (ocrRes?.currentTimestamp && !ocrRes.isSpreadsheet) {
          if (ocrRes.totalDuration) state.scan.detectedTotalDuration = ocrRes.totalDuration;
          return ocrRes.currentTimestamp;
        }
      }
    }

    const candidates = [
      { label: '🟠 VLC Time Hotspot', x: 0, y: naturalH - Math.floor(naturalH * 0.18), w: Math.floor(naturalW * 0.45), h: Math.floor(naturalH * 0.18), scale: 3.2 },
      { label: '🎬 Player Detected', x: 0, y: naturalH - Math.floor(naturalH * 0.18), w: naturalW, h: Math.floor(naturalH * 0.18), scale: 3.0 },
    ];
    for (const cand of candidates) {
      if (getRegionAverageLuminance(imgElement, cand.x, cand.y, cand.w, cand.h) > 125) continue;
      const processed = preprocessImageRegion(imgElement, cand.x, cand.y, cand.w, cand.h, cand.scale, 'binary');
      const ocrRes = await recognizeCropWithOcr(processed);
      if (ocrRes?.currentTimestamp && !ocrRes.isSpreadsheet) {
        if (ocrRes.totalDuration) state.scan.detectedTotalDuration = ocrRes.totalDuration;
        if (playerPill) {
          playerPill.textContent = cand.label;
          playerPill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/20 text-orange-400 border border-orange-500/30';
          playerPill.classList.remove('hidden');
        }
        return ocrRes.currentTimestamp;
      }
    }
  } catch (err) {}
  return null;
}

window.quickAdjustScanMinutes = function (deltaMinutes) {
  const input = document.getElementById('scanCurrentTimestamp');
  if (!input) return;
  const course = state.courses.find((c) => c.id === (state.scan.targetCourseId || state.activeCourseId));
  if (course?.type === COURSE_TYPES.PDF) {
    input.value = String(Math.max(0, (parseInt(input.value, 10) || 0) + deltaMinutes));
    updateScanDeltaPreview();
    return;
  }
  input.value = formatSeconds(Math.max(0, (parseTimestamp(input.value) || 0) + deltaMinutes * 60));
  updateScanDeltaPreview();
};

function updateScanDeltaPreview() {
  const course = state.courses.find((c) => c.id === (state.scan.targetCourseId || state.activeCourseId));
  const inputVal = document.getElementById('scanCurrentTimestamp')?.value || '';
  const deltaEl = document.getElementById('scanDeltaPreview');
  const prevCompEl = document.getElementById('scanPreviousComparison');

  if (course?.type === COURSE_TYPES.PDF) {
    const oldPage = course.currentPage || 0;
    const newPage = Math.max(0, parseInt(inputVal, 10) || 0);
    const deltaPages = Math.max(0, newPage - oldPage);
    if (deltaEl) deltaEl.textContent = `+${deltaPages} Page${deltaPages !== 1 ? 's' : ''}`;
    if (prevCompEl) prevCompEl.textContent = `Page ${oldPage} → Page ${Math.min(course.totalPages || newPage, newPage)}`;
    return;
  }

  const oldProgressSec = course?.currentProgressSeconds || 0;
  const newSec = parseTimestamp(inputVal);
  const deltaSec = newSec >= oldProgressSec ? newSec - oldProgressSec : newSec;
  const newCourseProgress = newSec >= oldProgressSec ? newSec : Math.min(course?.totalDurationSeconds || 86400, oldProgressSec + newSec);

  state.scan.deltaSeconds = deltaSec;
  state.scan.targetCourseProgress = newCourseProgress;
  if (deltaEl) deltaEl.textContent = `+${formatDurationHuman(deltaSec)}`;
  if (prevCompEl) prevCompEl.textContent = `Progress: ${formatSeconds(oldProgressSec)} → ${formatSeconds(newCourseProgress)}`;
}

function saveScreenshotProgress() {
  const course = state.courses.find((c) => c.id === (state.scan.targetCourseId || state.activeCourseId));
  if (!course) return;
  const inputVal = document.getElementById('scanCurrentTimestamp')?.value || '';
  const sessionNote = document.getElementById('scanSessionNote')?.value.trim() || '';

  if (course.type === COURSE_TYPES.PDF) {
    const oldPage = course.currentPage || 0;
    const newPage = parseInt(inputVal, 10);
    if (isNaN(newPage) || newPage < 0) {
      showToast('Please enter a valid page number.', 'warning');
      return;
    }
    const clampedPage = Math.min(course.totalPages || newPage, newPage);
    const pagesDelta = Math.max(0, clampedPage - oldPage);
    course.currentPage = clampedPage;
    logStudySession({
      courseId: course.id, deltaSeconds: 0, pagesRead: pagesDelta, newPage: clampedPage,
      method: 'screenshot', studyMode: 'reading', screenshotUrl: state.scan.dataUrl || null,
      notes: sessionNote || `Page updated via screenshot: Page ${oldPage} → Page ${clampedPage}`,
    });
    saveState();
    window.closeModal('modalScreenshot');
    renderAll();
    showToast(`Updated ${course.title} to Page ${clampedPage}!`, 'success');
    return;
  }

  const newProgressSec = parseTimestamp(inputVal);
  if (newProgressSec <= 0 && inputVal.trim() === '') {
    showToast('Please enter a valid timestamp format (e.g. 02:45:10).', 'warning');
    return;
  }
  const oldProgressSec = course.currentProgressSeconds || 0;
  const deltaSec = newProgressSec >= oldProgressSec ? newProgressSec - oldProgressSec : newProgressSec;
  const finalCourseSec = Math.min(course.totalDurationSeconds || 86400, newProgressSec >= oldProgressSec ? newProgressSec : oldProgressSec + newProgressSec);

  course.currentProgressSeconds = finalCourseSec;
  course.lastUpdated = new Date().toISOString();
  course.tasks = (course.tasks || []).map((t) => (t.timestampSeconds <= finalCourseSec && !t.completed ? { ...t, completed: true, completedAt: new Date().toISOString() } : t));

  logStudySession({
    courseId: course.id, deltaSeconds: deltaSec, method: 'screenshot', studyMode: 'video',
    oldProgress: oldProgressSec, newProgress: finalCourseSec, screenshotUrl: state.scan.dataUrl || null,
    notes: sessionNote || `Progress updated from ${formatSeconds(oldProgressSec)} to ${formatSeconds(finalCourseSec)} (+${formatDurationHuman(deltaSec)})`,
  });
  saveState();
  window.closeModal('modalScreenshot');
  renderAll();
  if (window.confetti && typeof confetti === 'function') confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
  showToast(`Added +${formatDurationHuman(deltaSec)} to ${course.title}!`, 'success');
}

function setupImageCropSelector() {
  const previewState = document.getElementById('dropzonePreviewState');
  const previewImg = document.getElementById('previewImage');
  const cropBox = document.getElementById('cropSelectionBox');
  const cropLabel = document.getElementById('cropSelectionLabel');
  const btnClear = document.getElementById('btnClearCropSelection');
  const btnIsolateVlc = document.getElementById('btnIsolateVlcBar');
  if (!previewState || !previewImg || !cropBox) return;

  let isDragging = false, startX = 0, startY = 0;
  const clearCropBox = () => {
    cropBox.classList.add('hidden');
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
    btnClear?.classList.add('hidden');
  };

  btnClear?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); clearCropBox(); });

  previewState.addEventListener('mousedown', (e) => {
    if (e.target.closest('#btnRemoveImage') || e.target.closest('#btnClearCropSelection')) return;
    if (!previewImg.src || previewImg.src.startsWith('data:image/svg')) return;
    const rect = previewState.getBoundingClientRect();
    isDragging = true;
    startX = e.clientX - rect.left;
    startY = e.clientY - rect.top;
    Object.assign(cropBox.style, { left: `${startX}px`, top: `${startY}px`, width: '0px', height: '0px' });
    cropBox.classList.remove('hidden');
    if (cropLabel) cropLabel.textContent = 'Selecting Scan Area...';
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const rect = previewState.getBoundingClientRect();
    const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    Object.assign(cropBox.style, {
      left: `${Math.min(startX, curX)}px`, top: `${Math.min(startY, curY)}px`,
      width: `${Math.abs(curX - startX)}px`, height: `${Math.abs(curY - startY)}px`,
    });
  });

  window.addEventListener('mouseup', async (e) => {
    if (!isDragging) return;
    isDragging = false;
    const rect = previewState.getBoundingClientRect();
    const endX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const endY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    let boxLeft = Math.min(startX, endX), boxTop = Math.min(startY, endY);
    let boxW = Math.abs(endX - startX), boxH = Math.abs(endY - startY);

    const metrics = getImageDisplayMetrics(previewImg);
    if (!metrics || metrics.dispW <= 0 || metrics.dispH <= 0) return;

    if (boxW < 12 || boxH < 8) {
      if (endX - metrics.offsetX < 0 || endX - metrics.offsetX > metrics.dispW || endY - metrics.offsetY < 0 || endY - metrics.offsetY > metrics.dispH) {
        clearCropBox();
        return;
      }
      boxW = Math.min(metrics.dispW, (380 / metrics.natW) * metrics.dispW);
      boxH = Math.min(metrics.dispH, (90 / metrics.natH) * metrics.dispH);
      boxLeft = Math.max(metrics.offsetX, Math.min(metrics.offsetX + metrics.dispW - boxW, endX - boxW / 2));
      boxTop = Math.max(metrics.offsetY, Math.min(metrics.offsetY + metrics.dispH - boxH, endY - boxH / 2));
      Object.assign(cropBox.style, { left: `${boxLeft}px`, top: `${boxTop}px`, width: `${boxW}px`, height: `${boxH}px` });
      cropBox.classList.remove('hidden');
    }

    btnClear?.classList.remove('hidden');
    const natCropX = Math.max(0, Math.min(metrics.natW, Math.round(((boxLeft - metrics.offsetX) / metrics.dispW) * metrics.natW)));
    const natCropY = Math.max(0, Math.min(metrics.natH, Math.round(((boxTop - metrics.offsetY) / metrics.dispH) * metrics.natH)));
    const natCropW = Math.max(10, Math.min(metrics.natW - natCropX, Math.round((boxW / metrics.dispW) * metrics.natW)));
    const natCropH = Math.max(10, Math.min(metrics.natH - natCropY, Math.round((boxH / metrics.dispH) * metrics.natH)));
    await scanCroppedRegion(natCropX, natCropY, natCropW, natCropH);
  });

  btnIsolateVlc?.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!previewImg.src || previewImg.src.startsWith('data:image/svg')) return;
    const metrics = getImageDisplayMetrics(previewImg);
    if (!metrics) return;
    const vlcH = Math.floor(metrics.natH * 0.18), vlcY = metrics.natH - vlcH;
    Object.assign(cropBox.style, {
      left: `${metrics.offsetX}px`, top: `${metrics.offsetY + (vlcY / metrics.natH) * metrics.dispH}px`,
      width: `${metrics.dispW}px`, height: `${(vlcH / metrics.natH) * metrics.dispH}px`,
    });
    cropBox.classList.remove('hidden');
    btnClear?.classList.remove('hidden');
    if (cropLabel) cropLabel.textContent = 'VLC Player Bar (Bottom 18%)';
    await scanCroppedRegion(0, vlcY, metrics.natW, vlcH);
  });
}

async function scanCroppedRegion(cropX, cropY, cropW, cropH) {
  const previewImg = document.getElementById('previewImage');
  const statusText = document.getElementById('scanningStatusText');
  const methodBadge = document.getElementById('scanMethodBadge');
  const playerPill = document.getElementById('playerTypeDetectedPill');
  const cropLabel = document.getElementById('cropSelectionLabel');
  const timeInput = document.getElementById('scanCurrentTimestamp');

  document.getElementById('scanningStatusCard')?.classList.remove('hidden');
  if (statusText) statusText.textContent = 'Extracting time from selected box (spreadsheets excluded)...';
  if (cropLabel) cropLabel.textContent = 'Scanning Selected Area...';

  try {
    let detected = await analyzeLocalCanvas(previewImg, { x: Math.round(cropX + cropW / 2), y: Math.round(cropY + cropH / 2), width: cropW, height: cropH });
    if (!detected && OllamaVisionService.isOllamaAvailable) {
      if (statusText) statusText.textContent = 'Verifying selected box with Ollama Vision...';
      const cropUrl = extractImageRegionDataUrl(previewImg, cropX / (previewImg.naturalWidth || 1), cropY / (previewImg.naturalHeight || 1), cropW / (previewImg.naturalWidth || 1), cropH / (previewImg.naturalHeight || 1));
      if (cropUrl) detected = await analyzeWithOllamaVision(cropUrl, { isCrop: true });
    }

    if (detected) {
      state.scan.detectedTimestamp = detected;
      state.scan.detectedSeconds = parseTimestamp(detected);
      if (timeInput) timeInput.value = detected;
      if (statusText) statusText.textContent = `🎯 Extracted from player: ${detected}!`;
      if (methodBadge) {
        methodBadge.textContent = 'Real OCR (Isolated Box)';
        methodBadge.className = 'px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
      }
      if (cropLabel) cropLabel.textContent = `🎯 ${detected}`;
      if (playerPill) {
        playerPill.textContent = '🎯 Region Isolated';
        playerPill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30';
        playerPill.classList.remove('hidden');
      }
      updateScanDeltaPreview();
    } else {
      if (statusText) statusText.textContent = 'Could not find a valid timestamp in that box.';
      if (cropLabel) cropLabel.textContent = 'No timestamp in box';
    }
  } catch (err) {}
}
