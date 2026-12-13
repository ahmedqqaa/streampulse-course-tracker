/**
 * DeepStudy Image Preprocessing, Text Extraction & OCR Worker Helpers
 */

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
    if (m[1]) continue;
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
