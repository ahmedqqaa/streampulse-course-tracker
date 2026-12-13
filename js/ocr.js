/**
 * StreamPulse Screenshot OCR & Visual Timestamp / PDF Page Extractor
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

  const emptyState = document.getElementById('dropzoneEmptyState');
  const previewState = document.getElementById('dropzonePreviewState');
  const previewImg = document.getElementById('previewImage');
  const laser = document.getElementById('scannerLaser');
  const statusCard = document.getElementById('scanningStatusCard');
  const timeInput = document.getElementById('scanCurrentTimestamp');
  const noteInput = document.getElementById('scanSessionNote');
  const tsLabel = document.getElementById('scanTimestampLabel');

  if (emptyState) emptyState.classList.remove('hidden');
  if (previewState) previewState.classList.add('hidden');
  if (previewImg) previewImg.src = '';
  if (laser) laser.classList.add('hidden');
  if (statusCard) statusCard.classList.add('hidden');
  if (tsLabel) tsLabel.textContent = isPdf ? 'Detected Page Number' : 'Detected Timestamp (HH:MM:SS)';
  if (timeInput) {
    timeInput.placeholder = isPdf ? 'e.g. 42' : '04:15:20';
    timeInput.value = isPdf ? String(currentPage) : formatSeconds(currentSec);
  }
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

function extractTimestampsFromAiResponse(content) {
  if (!content) return { currentTimestamp: null, totalDuration: null };
  let currentTimestamp = null;
  let totalDuration = null;

  const jsonMatch = content.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const obj = Array.isArray(parsed) ? parsed[0] : parsed;
      if (obj && typeof obj === 'object') {
        const cur = obj.currentTimestamp || obj.currentTime || obj.elapsed || obj.timestamp || obj.time;
        const tot = obj.totalDuration || obj.duration || obj.total || obj.totalTime;
        if (cur && typeof cur === 'string') {
          if (cur.includes('/')) {
            const parts = cur.split('/').map((s) => s.trim());
            currentTimestamp = parts[0];
            if (!tot && parts[1]) totalDuration = parts[1];
          } else {
            currentTimestamp = cur;
          }
        }
        if (tot && typeof tot === 'string') totalDuration = tot;
      }
    } catch (e) {}
  }

  if (!currentTimestamp) {
    const extracted = normalizeAndExtractTimestamps(content);
    if (extracted.length > 0) {
      currentTimestamp = selectBestCurrentTimestamp(extracted);
      if (extracted.length > 1) totalDuration = extracted[extracted.length - 1];
    }
  }

  if (currentTimestamp && totalDuration) {
    const curSec = parseTimestamp(currentTimestamp);
    const totSec = parseTimestamp(totalDuration);
    if (curSec > 0 && totSec > 0 && curSec > totSec) {
      [currentTimestamp, totalDuration] = [totalDuration, currentTimestamp];
    }
  }

  return { currentTimestamp, totalDuration };
}

function extractPageNumberFromText(rawText, maxPages = 5000) {
  if (!rawText) return null;
  const patterns = [
    /\b(\d{1,4})\s*(?:\/|of)\s*(\d{1,4})\b/i,
    /\b(?:page|pg|p\.?)\s*(\d{1,4})\b/i,
  ];
  for (const re of patterns) {
    const m = rawText.match(re);
    if (m) {
      const p = parseInt(m[1], 10);
      if (p >= 1 && p <= maxPages) return p;
    }
  }
  return null;
}

function extractImageCropAtPoint(imgElement, clickX, clickY, boxW = 400, boxH = 120) {
  try {
    const natW = imgElement.naturalWidth || 1920;
    const natH = imgElement.naturalHeight || 1080;
    const w = Math.min(boxW, natW);
    const h = Math.min(boxH, natH);
    const sx = Math.max(0, Math.min(natW - w, Math.round(clickX - w / 2)));
    const sy = Math.max(0, Math.min(natH - h, Math.round(clickY - h / 2)));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgElement, sx, sy, w, h, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch (e) {
    return null;
  }
}

function extractImageRegionDataUrl(imgElement, relX, relY, relW, relH) {
  try {
    const natW = imgElement.naturalWidth || 1920;
    const natH = imgElement.naturalHeight || 1080;
    const sx = Math.floor(natW * relX);
    const sy = Math.floor(natH * relY);
    const sw = Math.floor(natW * relW);
    const sh = Math.floor(natH * relH);

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgElement, sx, sy, sw, sh, 0, 0, sw, sh);
    return canvas.toDataURL('image/jpeg', 0.90);
  } catch (e) {
    return null;
  }
}

function isSpreadsheetData(rawText) {
  if (!rawText) return false;
  const timestamps = rawText.match(/\b\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\b/g) || [];
  if (timestamps.length >= 3) return true;

  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
  let multiNumLines = 0;
  for (const line of lines) {
    const numbers = line.match(/\b\d+(?:[.,]\d+)?\b/g) || [];
    if (numbers.length >= 2) multiNumLines++;
  }
  return multiNumLines >= 2;
}

function getRegionAverageLuminance(imgElement, cropX, cropY, cropW, cropH) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(100, Math.max(10, cropW));
    canvas.height = Math.min(40, Math.max(10, cropH));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgElement, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let totalLum = 0;
    for (let i = 0; i < data.length; i += 4) {
      totalLum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return totalLum / (data.length / 4 || 1);
  } catch (e) {
    return 128;
  }
}

function getImageDisplayMetrics(img) {
  if (!img) return null;
  const rect = img.getBoundingClientRect();
  const natW = img.naturalWidth || rect.width;
  const natH = img.naturalHeight || rect.height;
  if (natW <= 0 || natH <= 0 || rect.width <= 0 || rect.height <= 0) return null;

  const imgRatio = natW / natH;
  const elemRatio = rect.width / rect.height;

  let dispW = rect.width;
  let dispH = rect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (elemRatio > imgRatio) {
    dispW = rect.height * imgRatio;
    offsetX = (rect.width - dispW) / 2;
  } else {
    dispH = rect.width / imgRatio;
    offsetY = (rect.height - dispH) / 2;
  }

  return { rect, natW, natH, dispW, dispH, offsetX, offsetY };
}

async function handleScreenshotFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  state.scan.file = file;

  const reader = new FileReader();
  reader.onload = async (e) => {
    state.scan.dataUrl = e.target.result;
    const previewImg = document.getElementById('previewImage');
    const emptyState = document.getElementById('dropzoneEmptyState');
    const previewState = document.getElementById('dropzonePreviewState');
    const laser = document.getElementById('scannerLaser');
    const statusCard = document.getElementById('scanningStatusCard');
    const statusText = document.getElementById('scanningStatusText');
    const methodBadge = document.getElementById('scanMethodBadge');
    const playerPill = document.getElementById('playerTypeDetectedPill');
    const hint = document.getElementById('pinpointHint');

    if (previewImg) previewImg.src = e.target.result;
    emptyState?.classList.add('hidden');
    previewState?.classList.remove('hidden');
    laser?.classList.remove('hidden');
    statusCard?.classList.remove('hidden');
    hint?.classList.remove('hidden');

    const targetCourse = state.courses.find((c) => c.id === state.scan.targetCourseId) || getActiveCourse();
    const isPdf = targetCourse?.type === COURSE_TYPES.PDF;

    try {
      const apiKey = state.settings.geminiApiKey?.trim();
      let detectedTime = null;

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

      if (statusText) statusText.textContent = 'Scanning video player toolbar with Real OCR (spreadsheets/Excel excluded)...';
      if (methodBadge) {
        methodBadge.textContent = 'Real OCR';
        methodBadge.className = 'px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
      }

      detectedTime = await analyzeLocalCanvas(previewImg);

      if (!detectedTime) {
        if (!OllamaVisionService.isOllamaAvailable) {
          await OllamaVisionService.checkStatus().catch(() => {});
        }

        if (OllamaVisionService.isOllamaAvailable) {
          if (statusText) statusText.textContent = 'Searching for player with Ollama Vision (Excel data ignored)...';
          if (methodBadge) {
            methodBadge.textContent = 'Ollama Vision';
            methodBadge.className = 'px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
          }

          const bottomToolbarUrl = extractImageRegionDataUrl(previewImg, 0, 0.75, 1.0, 0.25);
          if (bottomToolbarUrl) {
            detectedTime = await analyzeWithOllamaVision(bottomToolbarUrl, { isCrop: true });
          }
          if (!detectedTime) {
            detectedTime = await analyzeWithOllamaVision(e.target.result);
          }

          if (detectedTime && playerPill) {
            playerPill.textContent = '✨ Ollama Vision Matched';
            playerPill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
            playerPill.classList.remove('hidden');
          }
        }
      }

      if (!detectedTime && apiKey) {
        if (statusText) statusText.textContent = 'Analyzing screenshot with Gemini Vision AI...';
        detectedTime = await analyzeWithGeminiAPI(e.target.result, apiKey);
      }

      if (detectedTime) {
        state.scan.detectedTimestamp = detectedTime;
        state.scan.detectedSeconds = parseTimestamp(detectedTime);
        const timeInput = document.getElementById('scanCurrentTimestamp');
        if (timeInput) timeInput.value = detectedTime;
        if (statusText) statusText.textContent = `Timestamp found: ${detectedTime}! (Spreadsheet data excluded). Confirm or edit below.`;
      } else if (statusText) {
        statusText.textContent = 'Drag a box or click directly over your VLC/YouTube player toolbar to isolate it!';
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

    // Check top 15% and bottom 15% toolbars for page indicators like "42 / 350"
    const regions = [
      { x: 0, y: 0, w: natW, h: Math.floor(natH * 0.16) },
      { x: 0, y: natH - Math.floor(natH * 0.16), w: natW, h: Math.floor(natH * 0.16) },
    ];
    for (const r of regions) {
      const url = preprocessImageRegion(imgElement, r.x, r.y, r.w, r.h, 2.5, 'binary');
      const res = await fetch('/api/ai/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: url }),
      }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (res && res.text) {
        const p = extractPageNumberFromText(res.text, maxPages);
        if (p) return p;
      }
    }

    // Fallback to Ollama Vision
    if (OllamaVisionService.isOllamaAvailable) {
      const base64Image = await downscaleBase64Image(dataUrl, 1280, 0.85);
      const payload = {
        model: 'qwen3.5:0.8b',
        think: false,
        stream: false,
        options: { temperature: 0.1, num_ctx: 2048, num_predict: 128 },
        messages: [
          { role: 'system', content: 'Read the current page number from this PDF/book screenshot. Return JSON: {"currentPage": number}' },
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

  const prompt = `You are an expert at analyzing video player screenshots from VLC Media Player, YouTube, and desktop video players.
IMPORTANT: The screenshot may contain spreadsheets, Microsoft Excel, or tables with numbers.
DO NOT extract numbers from spreadsheet cells or document text.
ONLY extract from the video player playback toolbar:
- "currentTimestamp": The elapsed time on the left of the slider (HH:MM:SS or MM:SS).
- "totalDuration": Total duration on the right of the slider.
- "videoTitle": Any visible course or file title.

Respond strictly in valid JSON without markdown wrapping:
{"currentTimestamp": "HH:MM:SS", "totalDuration": "HH:MM:SS", "videoTitle": "string"}`;

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          { parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: pureBase64 } }] },
        ],
        generationConfig: { response_mime_type: 'application/json' },
      }),
    }
  );

  if (!resp.ok) throw new Error('Gemini API call failed');
  const res = await resp.json();
  const text = res.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;

  const parsed = JSON.parse(text.replace(/```json/g, '').replace(/```/g, '').trim());
  return parsed.currentTimestamp || null;
}

async function analyzeWithOllamaVision(dataUrl, opts = {}) {
  try {
    const isCrop = !!opts.isCrop;
    const base64Image = isCrop
      ? dataUrl.replace(/^data:image\/[a-z]+;base64,/, '')
      : await downscaleBase64Image(dataUrl, 1280, 0.90);

    const systemPrompt = isCrop
      ? 'You are an expert OCR system. Read the playback timestamp shown in this close-up crop of a video player (VLC Media Player or YouTube). Extract the elapsed playback timestamp (e.g. "00:24:18" or "15:30"). Do NOT extract any data from spreadsheet cells or document text. Return JSON: {"currentTimestamp": "HH:MM:SS"}'
      : 'You are an expert OCR and video player analysis system. Analyze this screenshot of VLC Media Player or YouTube. DO NOT extract numbers from spreadsheet cells, tables, or document text. ONLY locate the VIDEO PLAYER window playback slider: 1. Elapsed playback time on the LEFT (e.g. "00:24:18"). 2. Total video duration on the RIGHT (e.g. "01:50:00"; ignore negative countdowns). Return valid JSON: {"currentTimestamp": "HH:MM:SS", "totalDuration": "HH:MM:SS"}';

    const userPrompt = isCrop
      ? 'Read the playback timestamp in this cropped area, ignoring any spreadsheet data.'
      : 'Extract the video player playback timestamp from this screenshot. Ignore all Excel spreadsheet cells.';

    const payload = {
      model: 'qwen3.5:0.8b',
      think: false,
      stream: false,
      options: { temperature: 0.1, num_ctx: 2048, num_predict: 256 },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt, images: [base64Image] },
      ],
    };

    let data = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

    if (!data) {
      data = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }

    if (data) {
      const content = data.message?.content || data.response || data.message?.thinking || '';
      const { currentTimestamp, totalDuration } = extractTimestampsFromAiResponse(content);
      if (totalDuration) state.scan.detectedTotalDuration = totalDuration;
      if (currentTimestamp) {
        const sec = parseTimestamp(currentTimestamp);
        return sec > 0 ? formatSeconds(sec) : currentTimestamp;
      }
    }
  } catch (err) {
    console.warn('Ollama Vision screenshot analysis error:', err.message);
  }
  return null;
}

function downscaleBase64Image(dataUrl, maxDim = 1280, jpegQuality = 0.90) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const origW = img.naturalWidth || 1280;
      const origH = img.naturalHeight || 720;
      if (origW <= maxDim && origH <= maxDim) {
        resolve(dataUrl.replace(/^data:image\/[a-z]+;base64,/, ''));
        return;
      }
      const { targetW, targetH } = getDownscaledDimensions(origW, origH, maxDim);
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL('image/jpeg', jpegQuality).replace(/^data:image\/[a-z]+;base64,/, ''));
    };
    img.onerror = () => resolve(dataUrl.replace(/^data:image\/[a-z]+;base64,/, ''));
    img.src = dataUrl;
  });
}

function preprocessImageRegion(img, cropX, cropY, cropW, cropH, upscale = 3.2, mode = 'binary') {
  const canvas = document.createElement('canvas');
  const w = Math.max(10, Math.floor(cropW));
  const h = Math.max(10, Math.floor(cropH));

  canvas.width = Math.floor(w * upscale);
  canvas.height = Math.floor(h * upscale);

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, cropX, cropY, w, h, 0, 0, canvas.width, canvas.height);

  if (mode === 'raw') return canvas.toDataURL('image/png');

  try {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    const width = canvas.width;
    const height = canvas.height;

    if (mode === 'contrast' || mode === 'invert_contrast') {
      const invert = mode === 'invert_contrast';
      let minLum = 255;
      let maxLum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
      }
      const range = maxLum - minLum || 1;
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        let stretched = Math.round(((lum - minLum) / range) * 255);
        if (invert) stretched = 255 - stretched;
        data[i] = data[i + 1] = data[i + 2] = stretched;
      }
      ctx.putImageData(imgData, 0, 0);
    } else {
      let totalLuminance = 0;
      let borderLuminance = 0;
      let borderCount = 0;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          totalLuminance += lum;
          if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) {
            borderLuminance += lum;
            borderCount++;
          }
        }
      }

      const avgLum = totalLuminance / (width * height || 1);
      const bgLum = borderCount > 0 ? borderLuminance / borderCount : avgLum;
      const isDarkBackground = bgLum <= 135;
      const threshold = isDarkBackground
        ? Math.min(220, Math.max(65, bgLum + 30))
        : Math.min(210, Math.max(65, bgLum - 35));

      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const isTextPixel = isDarkBackground ? lum > threshold : lum < threshold;
        data[i] = data[i + 1] = data[i + 2] = isTextPixel ? 0 : 255;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const pad = 16;
    const paddedCanvas = document.createElement('canvas');
    paddedCanvas.width = canvas.width + pad * 2;
    paddedCanvas.height = canvas.height + pad * 2;
    const pCtx = paddedCanvas.getContext('2d');
    pCtx.fillStyle = '#ffffff';
    pCtx.fillRect(0, 0, paddedCanvas.width, paddedCanvas.height);
    pCtx.drawImage(canvas, pad, pad);
    return paddedCanvas.toDataURL('image/png');
  } catch (err) {}

  return canvas.toDataURL('image/png');
}

function normalizeAndExtractTimestamps(text) {
  if (!text) return [];
  const cleaned = text
    .replace(/\//g, ' / ')
    .replace(/[oO]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/[S]/g, '5')
    .replace(/(\d{1,2})\s*[:;.,'"-]\s*(\d{2})\s*[:;.,'"-]\s*(\d{2})/g, '$1:$2:$3')
    .replace(/(\d{1,2})\s*[:;.,'"]\s*(\d{2})/g, '$1:$2')
    .replace(/(\d{1,2})\s+(\d{2})\s+(\d{2})/g, '$1:$2:$3')
    .replace(/(\d{1,2})\s+(\d{2})/g, '$1:$2');

  const matches = [...cleaned.matchAll(/(-)?\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g)];
  const valid = [];

  for (const m of matches) {
    if (m[1]) continue; // Discard negative remaining countdowns
    const parts = m[2].split(':').map((p) => parseInt(p, 10));
    if (parts.length === 3 && parts[1] < 60 && parts[2] < 60) {
      valid.push(formatSeconds(parts[0] * 3600 + parts[1] * 60 + parts[2]));
    } else if (parts.length === 2 && parts[1] < 60) {
      valid.push(formatSeconds(parts[0] * 60 + parts[1]));
    }
  }
  return valid;
}

function selectBestCurrentTimestamp(timestamps) {
  if (!timestamps || timestamps.length === 0 || timestamps.length >= 3) return null;
  if (timestamps.length === 1) return timestamps[0];
  const sorted = [...timestamps].filter((t) => parseTimestamp(t) > 0).sort((a, b) => parseTimestamp(a) - parseTimestamp(b));
  return sorted.length > 0 ? sorted[0] : timestamps[0];
}

let cachedClientTesseractWorker = null;
async function getClientTesseractWorker() {
  if (typeof Tesseract === 'undefined' || !Tesseract.createWorker) return null;
  if (!cachedClientTesseractWorker) {
    try {
      cachedClientTesseractWorker = await Tesseract.createWorker('eng');
      await cachedClientTesseractWorker.setParameters({
        tessedit_char_whitelist: '0123456789:.-/ ',
        tessedit_pageseg_mode: '6',
      });
    } catch (e) {
      cachedClientTesseractWorker = null;
    }
  }
  return cachedClientTesseractWorker;
}

async function recognizeCropWithOcr(processedDataUrl) {
  try {
    const res = await fetch('/api/ai/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: processedDataUrl }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        if (data.isSpreadsheet) {
          return { currentTimestamp: null, totalDuration: null, isSpreadsheet: true, method: 'Server OCR (Spreadsheet Rejected)' };
        }
        if (data.currentTimestamp) {
          return { currentTimestamp: data.currentTimestamp, totalDuration: data.totalDuration, isSpreadsheet: false, method: 'Server OCR' };
        }
      }
    }
  } catch (e) {}

  try {
    const worker = await getClientTesseractWorker();
    if (worker) {
      for (const psm of ['6', '11']) {
        await worker.setParameters({ tessedit_pageseg_mode: psm });
        const ret = await worker.recognize(processedDataUrl);
        const rawText = ret.data?.text || '';
        if (isSpreadsheetData(rawText)) {
          return { currentTimestamp: null, totalDuration: null, isSpreadsheet: true, method: 'Client OCR (Spreadsheet Rejected)' };
        }
        const timestamps = normalizeAndExtractTimestamps(rawText);
        const best = selectBestCurrentTimestamp(timestamps);
        if (best) {
          const sorted = timestamps.length >= 2 ? [...timestamps].sort((a, b) => parseTimestamp(a) - parseTimestamp(b)) : [];
          return { currentTimestamp: best, totalDuration: sorted[sorted.length - 1] || null, isSpreadsheet: false, method: 'Client Tesseract' };
        }
      }
    }
  } catch (e) {}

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
        if (ocrRes && ocrRes.currentTimestamp && !ocrRes.isSpreadsheet) {
          if (ocrRes.totalDuration) state.scan.detectedTotalDuration = ocrRes.totalDuration;
          return ocrRes.currentTimestamp;
        }
      }
    }

    const candidates = [
      { label: '🟠 VLC Time Hotspot', x: 0, y: naturalH - Math.floor(naturalH * 0.18), w: Math.floor(naturalW * 0.45), h: Math.floor(naturalH * 0.18), scale: 3.2 },
      { label: '🟠 VLC Toolbar Matched', x: 0, y: Math.max(0, naturalH - Math.floor(naturalH * 0.12) - Math.floor(naturalH * 0.045)), w: Math.floor(naturalW * 0.50), h: Math.floor(naturalH * 0.12), scale: 3.2 },
      { label: '🎬 Player Detected', x: 0, y: naturalH - Math.floor(naturalH * 0.18), w: naturalW, h: Math.floor(naturalH * 0.18), scale: 3.0 },
    ];

    for (const cand of candidates) {
      const lum = getRegionAverageLuminance(imgElement, cand.x, cand.y, cand.w, cand.h);
      if (lum > 125) continue;
      const processed = preprocessImageRegion(imgElement, cand.x, cand.y, cand.w, cand.h, cand.scale, 'binary');
      const ocrRes = await recognizeCropWithOcr(processed);
      if (ocrRes && ocrRes.currentTimestamp && !ocrRes.isSpreadsheet) {
        if (ocrRes.totalDuration) state.scan.detectedTotalDuration = ocrRes.totalDuration;
        if (playerPill) {
          playerPill.textContent = cand.label;
          playerPill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/20 text-orange-400 border border-orange-500/30';
          playerPill.classList.remove('hidden');
        }
        return ocrRes.currentTimestamp;
      }
    }
  } catch (err) {
    console.error('High-precision OCR error:', err);
  }
  return null;
}

window.quickAdjustScanMinutes = function (deltaMinutes) {
  const input = document.getElementById('scanCurrentTimestamp');
  if (!input) return;

  const course = state.courses.find((c) => c.id === (state.scan.targetCourseId || state.activeCourseId));
  if (course?.type === COURSE_TYPES.PDF) {
    const curPage = parseInt(input.value, 10) || 0;
    input.value = String(Math.max(0, curPage + deltaMinutes));
    updateScanDeltaPreview();
    return;
  }

  const currentSec = parseTimestamp(input.value) || 0;
  input.value = formatSeconds(Math.max(0, currentSec + deltaMinutes * 60));
  updateScanDeltaPreview();
};

function updateScanDeltaPreview() {
  const courseId = state.scan.targetCourseId || state.activeCourseId;
  const course = state.courses.find((c) => c.id === courseId);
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
  let deltaSec = 0;
  let newCourseProgress = oldProgressSec;

  if (newSec >= oldProgressSec) {
    deltaSec = newSec - oldProgressSec;
    newCourseProgress = newSec;
  } else {
    deltaSec = newSec;
    newCourseProgress = Math.min(course ? course.totalDurationSeconds || 86400 : 86400, oldProgressSec + newSec);
  }

  state.scan.deltaSeconds = deltaSec;
  state.scan.targetCourseProgress = newCourseProgress;

  if (deltaEl) deltaEl.textContent = `+${formatDurationHuman(deltaSec)}`;
  if (prevCompEl) {
    prevCompEl.textContent = newSec >= oldProgressSec
      ? `Progress: ${formatSeconds(oldProgressSec)} → ${formatSeconds(newCourseProgress)}`
      : `Video: ${formatSeconds(newSec)} | Course: ${formatSeconds(oldProgressSec)} → ${formatSeconds(newCourseProgress)}`;
  }
}

function saveScreenshotProgress() {
  const courseId = state.scan.targetCourseId || state.activeCourseId;
  const course = state.courses.find((c) => c.id === courseId);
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
      courseId: course.id,
      deltaSeconds: 0,
      pagesRead: pagesDelta,
      newPage: clampedPage,
      method: 'screenshot',
      studyMode: 'reading',
      screenshotUrl: state.scan.dataUrl || null,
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
  let deltaSec = 0;
  let finalCourseSec = oldProgressSec;

  if (newProgressSec >= oldProgressSec) {
    deltaSec = newProgressSec - oldProgressSec;
    finalCourseSec = Math.min(course.totalDurationSeconds || 86400, newProgressSec);
  } else {
    deltaSec = newProgressSec;
    finalCourseSec = Math.min(course.totalDurationSeconds || 86400, oldProgressSec + newProgressSec);
  }

  course.currentProgressSeconds = finalCourseSec;
  course.lastUpdated = new Date().toISOString();
  course.tasks = (course.tasks || []).map((task) => {
    if (task.timestampSeconds <= finalCourseSec && !task.completed) {
      return { ...task, completed: true, completedAt: new Date().toISOString() };
    }
    return task;
  });

  logStudySession({
    courseId: course.id,
    deltaSeconds: deltaSec,
    method: 'screenshot',
    studyMode: 'video',
    oldProgress: oldProgressSec,
    newProgress: finalCourseSec,
    screenshotUrl: state.scan.dataUrl || null,
    notes: sessionNote || `Progress updated from ${formatSeconds(oldProgressSec)} to ${formatSeconds(finalCourseSec)} (+${formatDurationHuman(deltaSec)})`,
  });

  saveState();
  window.closeModal('modalScreenshot');
  renderAll();

  if (window.confetti && typeof confetti === 'function') {
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 }, colors: ['#6366f1', '#06b6d4', '#10b981', '#f59e0b'] });
  }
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

  let isDragging = false;
  let startX = 0;
  let startY = 0;

  function clearCropBox() {
    cropBox.classList.add('hidden');
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
    btnClear?.classList.add('hidden');
  }

  btnClear?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearCropBox();
  });

  previewState.addEventListener('mousedown', (e) => {
    if (e.target.closest('#btnRemoveImage') || e.target.closest('#btnClearCropSelection')) return;
    if (!previewImg.src || previewImg.src.startsWith('data:image/svg')) return;

    const rect = previewState.getBoundingClientRect();
    isDragging = true;
    startX = e.clientX - rect.left;
    startY = e.clientY - rect.top;

    cropBox.style.left = `${startX}px`;
    cropBox.style.top = `${startY}px`;
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
    cropBox.classList.remove('hidden');
    if (cropLabel) cropLabel.textContent = 'Selecting Scan Area...';
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const rect = previewState.getBoundingClientRect();
    const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

    cropBox.style.left = `${Math.min(startX, curX)}px`;
    cropBox.style.top = `${Math.min(startY, curY)}px`;
    cropBox.style.width = `${Math.abs(curX - startX)}px`;
    cropBox.style.height = `${Math.abs(curY - startY)}px`;
  });

  window.addEventListener('mouseup', async (e) => {
    if (!isDragging) return;
    isDragging = false;

    const rect = previewState.getBoundingClientRect();
    const endX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const endY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

    let boxLeft = Math.min(startX, endX);
    let boxTop = Math.min(startY, endY);
    let boxW = Math.abs(endX - startX);
    let boxH = Math.abs(endY - startY);

    const metrics = getImageDisplayMetrics(previewImg);
    if (!metrics || metrics.dispW <= 0 || metrics.dispH <= 0) return;

    if (boxW < 12 || boxH < 8) {
      const clickRelX = endX - metrics.offsetX;
      const clickRelY = endY - metrics.offsetY;
      if (clickRelX < 0 || clickRelX > metrics.dispW || clickRelY < 0 || clickRelY > metrics.dispH) {
        clearCropBox();
        return;
      }
      boxW = Math.min(metrics.dispW, (380 / metrics.natW) * metrics.dispW);
      boxH = Math.min(metrics.dispH, (90 / metrics.natH) * metrics.dispH);
      boxLeft = Math.max(metrics.offsetX, Math.min(metrics.offsetX + metrics.dispW - boxW, endX - boxW / 2));
      boxTop = Math.max(metrics.offsetY, Math.min(metrics.offsetY + metrics.dispH - boxH, endY - boxH / 2));
      cropBox.style.left = `${boxLeft}px`;
      cropBox.style.top = `${boxTop}px`;
      cropBox.style.width = `${boxW}px`;
      cropBox.style.height = `${boxH}px`;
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

    const vlcH = Math.floor(metrics.natH * 0.18);
    const vlcY = metrics.natH - vlcH;
    cropBox.style.left = `${metrics.offsetX}px`;
    cropBox.style.top = `${metrics.offsetY + (vlcY / metrics.natH) * metrics.dispH}px`;
    cropBox.style.width = `${metrics.dispW}px`;
    cropBox.style.height = `${(vlcH / metrics.natH) * metrics.dispH}px`;
    cropBox.classList.remove('hidden');
    btnClear?.classList.remove('hidden');
    if (cropLabel) cropLabel.textContent = 'VLC Player Bar (Bottom 18%)';

    await scanCroppedRegion(0, vlcY, metrics.natW, vlcH);
  });
}

async function scanCroppedRegion(cropX, cropY, cropW, cropH) {
  const previewImg = document.getElementById('previewImage');
  const statusCard = document.getElementById('scanningStatusCard');
  const statusText = document.getElementById('scanningStatusText');
  const methodBadge = document.getElementById('scanMethodBadge');
  const playerPill = document.getElementById('playerTypeDetectedPill');
  const cropLabel = document.getElementById('cropSelectionLabel');
  const timeInput = document.getElementById('scanCurrentTimestamp');

  statusCard?.classList.remove('hidden');
  if (statusText) statusText.textContent = 'Extracting time from selected box (Excel data excluded)...';
  if (cropLabel) cropLabel.textContent = 'Scanning Selected Area...';

  try {
    let detected = await analyzeLocalCanvas(previewImg, {
      x: Math.round(cropX + cropW / 2),
      y: Math.round(cropY + cropH / 2),
      width: cropW,
      height: cropH,
    });

    if (!detected && OllamaVisionService.isOllamaAvailable) {
      if (statusText) statusText.textContent = 'Verifying selected box with Ollama Vision...';
      const cropUrl = extractImageRegionDataUrl(
        previewImg,
        cropX / (previewImg.naturalWidth || 1),
        cropY / (previewImg.naturalHeight || 1),
        cropW / (previewImg.naturalWidth || 1),
        cropH / (previewImg.naturalHeight || 1)
      );
      if (cropUrl) detected = await analyzeWithOllamaVision(cropUrl, { isCrop: true });
    }

    if (detected) {
      state.scan.detectedTimestamp = detected;
      state.scan.detectedSeconds = parseTimestamp(detected);
      if (timeInput) timeInput.value = detected;
      if (statusText) statusText.textContent = `🎯 Extracted from player: ${detected}! (Excel data excluded)`;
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
      if (statusText) statusText.textContent = 'Could not find a valid timestamp in that box. Try selecting closer to the numbers.';
      if (cropLabel) cropLabel.textContent = 'No timestamp in box';
    }
  } catch (err) {
    console.error('Error scanning cropped region:', err);
  }
}
