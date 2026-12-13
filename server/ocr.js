/**
 * DeepStudy Server OCR Engine & PDF/Timestamp Parsers
 */

const { readJsonBody, sendJson } = require('./config');

let tesseractJs = null;
try {
  tesseractJs = require('tesseract.js');
} catch (e) {
  console.warn('[OCR] tesseract.js not found in Node modules, fallback will be used');
}

let warmOcrWorker = null;
let warmOcrWorkerInitPromise = null;

function serverExtractPdfPageInfo(rawText, expectedTotal = 0) {
  if (!rawText) return { pageNumber: null, totalPages: null, confidence: null };
  const cleaned = rawText
    .replace(/[|]/g, '/')
    .replace(/[oO](?=\d)|(?<=\d)[oO]/g, '0')
    .replace(/[lI](?=\d)|(?<=\d)[lI]/g, '1');

  const fractionMatches = [...cleaned.matchAll(/(?:^|[^\d.])(\d{1,4})\s*(?:\/|\bof\b)\s*(\d{1,4})(?!\s*%)/gi)];
  for (const m of fractionMatches) {
    const p = parseInt(m[1], 10);
    const tot = parseInt(m[2], 10);
    if (p < 1 || tot < 2 || p > tot) continue;
    if (expectedTotal > 0) {
      if (tot === expectedTotal) {
        return { pageNumber: p, totalPages: tot, confidence: 'high' };
      }
      if (Math.abs(tot - expectedTotal) <= 3 && String(tot).length === String(expectedTotal).length) {
        return { pageNumber: p, totalPages: tot, confidence: 'medium' };
      }
    } else if (tot >= 5 && tot <= 5000) {
      return { pageNumber: p, totalPages: tot, confidence: 'medium' };
    }
  }

  return { pageNumber: null, totalPages: null, confidence: null };
}

function serverNormalizeAndExtractTimestamps(rawText) {
  if (!rawText) return [];
  const cleaned = rawText
    .replace(/[oO](?=\d)|(?<=\d)[oO]/g, '0')
    .replace(/[lI](?=\d)|(?<=\d)[lI]/g, '1')
    .replace(/(\d{1,2})\s*[:;.,'"]\s*(\d{2})\s*[:;.,'"]\s*(\d{2})/g, '$1:$2:$3')
    .replace(/(\d{1,2})\s*[:;.,'"]\s*(\d{2})/g, '$1:$2')
    .replace(/(\d{1,2})\s+(\d{2})\s+(\d{2})/g, '$1:$2:$3')
    .replace(/(\d{1,2})\s+(\d{2})/g, '$1:$2');

  const matches = [...cleaned.matchAll(/(-)?\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g)];
  const valid = [];
  for (const m of matches) {
    if (m[1]) continue;
    const parts = m[2].split(':').map(Number);
    if (parts.length === 3 && parts[1] < 60 && parts[2] < 60) valid.push(m[2]);
    else if (parts.length === 2 && parts[1] < 60) valid.push(m[2]);
  }
  return valid;
}

function serverIsSpreadsheetData(rawText) {
  if (!rawText) return false;
  const timestamps = serverNormalizeAndExtractTimestamps(rawText);
  if (timestamps.length >= 3) return true;
  const lines = rawText.split('\n').filter((l) => l.trim().length > 0);
  let multiColRows = 0;
  for (const line of lines) {
    if (line.trim().split(/\s+/).length >= 3) multiColRows++;
  }
  return lines.length >= 3 && multiColRows >= 2;
}

function serverSelectBestCurrentTimestamp(timestamps) {
  if (!timestamps || timestamps.length === 0 || timestamps.length >= 3) return null;
  if (timestamps.length === 1) return timestamps[0];
  const sorted = [...timestamps].sort((a, b) => {
    const parse = (s) => s.split(':').reduce((acc, v) => acc * 60 + Number(v), 0);
    return parse(a) - parse(b);
  });
  return sorted[0];
}

async function getWarmOcrWorker() {
  if (!tesseractJs || !tesseractJs.createWorker) return null;
  if (warmOcrWorker) return warmOcrWorker;
  if (!warmOcrWorkerInitPromise) {
    warmOcrWorkerInitPromise = (async () => {
      try {
        console.log('[OCR] Initializing warm singleton Tesseract worker...');
        const worker = await tesseractJs.createWorker('eng');
        await worker.setParameters({
          tessedit_char_whitelist: '0123456789:.-/ ',
          tessedit_pageseg_mode: '6',
        });
        warmOcrWorker = worker;
        console.log('[OCR] Warm singleton Tesseract worker ready (~60ms latency)');
        return worker;
      } catch (err) {
        console.error('[OCR] Failed to initialize Tesseract worker:', err.message);
        warmOcrWorkerInitPromise = null;
        return null;
      }
    })();
  }
  return warmOcrWorkerInitPromise;
}

function warmUpOcr() {
  getWarmOcrWorker().catch(() => {});
}

async function handleOcrRequest(req, res) {
  try {
    const payload = await readJsonBody(req);
    if (!payload.image) {
      return sendJson(res, 400, { success: false, error: 'Missing image in request body' });
    }

    const base64Data = payload.image.startsWith('data:image/')
      ? payload.image.replace(/^data:image\/\w+;base64,/, '')
      : payload.image;
    const imgBuffer = Buffer.from(base64Data, 'base64');

    const worker = await getWarmOcrWorker();
    if (!worker) {
      return sendJson(res, 503, { success: false, error: 'OCR worker unavailable on server' });
    }

    const t0 = Date.now();
    const isPdfMode = payload.mode === 'pdf';
    const expectedTotal = parseInt(payload.expectedTotalPages || '0', 10) || 0;

    if (isPdfMode) {
      const pdfWhitelist = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789:/.-[]() ';
      await worker.setParameters({ tessedit_char_whitelist: pdfWhitelist, tessedit_pageseg_mode: '6' });
      let result = await worker.recognize(imgBuffer);
      let rawText = result.data?.text || '';
      let pageInfo = serverExtractPdfPageInfo(rawText, expectedTotal);

      if (!pageInfo.pageNumber) {
        await worker.setParameters({ tessedit_pageseg_mode: '11' });
        result = await worker.recognize(imgBuffer);
        rawText = result.data?.text || '';
        pageInfo = serverExtractPdfPageInfo(rawText, expectedTotal);
      }

      await worker.setParameters({ tessedit_char_whitelist: '0123456789:.-/ ', tessedit_pageseg_mode: '6' });

      return sendJson(res, 200, {
        success: true,
        mode: 'pdf',
        text: rawText.trim(),
        pageNumber: pageInfo.pageNumber,
        totalPages: pageInfo.totalPages,
        confidence: pageInfo.confidence || null,
        latencyMs: Date.now() - t0,
      });
    }

    await worker.setParameters({ tessedit_char_whitelist: '0123456789:.-/ ', tessedit_pageseg_mode: '6' });
    let result = await worker.recognize(imgBuffer);
    let rawText = result.data?.text || '';
    let timestamps = serverNormalizeAndExtractTimestamps(rawText);
    let isSpreadsheet = serverIsSpreadsheetData(rawText);
    let best = isSpreadsheet ? null : serverSelectBestCurrentTimestamp(timestamps);

    for (const psm of ['11', '7']) {
      if (best || isSpreadsheet) break;
      await worker.setParameters({ tessedit_pageseg_mode: psm });
      result = await worker.recognize(imgBuffer);
      rawText = result.data?.text || '';
      timestamps = serverNormalizeAndExtractTimestamps(rawText);
      isSpreadsheet = serverIsSpreadsheetData(rawText);
      best = isSpreadsheet ? null : serverSelectBestCurrentTimestamp(timestamps);
    }

    let totalDuration = null;
    if (timestamps.length >= 2) {
      const sorted = [...timestamps].sort((a, b) => {
        const parse = (s) => s.split(':').reduce((acc, v) => acc * 60 + Number(v), 0);
        return parse(a) - parse(b);
      });
      totalDuration = sorted[sorted.length - 1];
    }

    return sendJson(res, 200, {
      success: true,
      text: rawText.trim(),
      timestamps,
      currentTimestamp: best,
      totalDuration,
      isSpreadsheet,
      latencyMs: Date.now() - t0,
    });
  } catch (err) {
    console.error('[OCR] Server OCR error:', err.message);
    return sendJson(res, 500, { success: false, error: err.message });
  }
}

module.exports = {
  serverExtractPdfPageInfo,
  serverNormalizeAndExtractTimestamps,
  serverIsSpreadsheetData,
  serverSelectBestCurrentTimestamp,
  warmUpOcr,
  handleOcrRequest,
};
