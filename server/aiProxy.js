/**
 * DeepStudy Local Ollama Proxy & Single-Concurrency Request Queue
 */

const http = require('http');
const { readJsonBody, sendJson } = require('./config');

let isAiRequestRunning = false;
const aiRequestQueue = [];

function processNextAiRequest() {
  if (isAiRequestRunning || aiRequestQueue.length === 0) return;
  const nextTask = aiRequestQueue.shift();
  isAiRequestRunning = true;
  nextTask()
    .catch((err) => console.error('AI Request error in queue:', err.message))
    .finally(() => {
      isAiRequestRunning = false;
      processNextAiRequest();
    });
}

function queueAiRequest(taskFn) {
  return new Promise((resolve, reject) => {
    if (aiRequestQueue.length >= 1) {
      const dropped = aiRequestQueue.shift();
      if (dropped && typeof dropped.reject === 'function') {
        dropped.reject(new Error('AI inference queue busy. Dropped older frame for latest.'));
      }
    }
    const wrappedTask = () => taskFn().then(resolve).catch(reject);
    wrappedTask.reject = reject;
    aiRequestQueue.push(wrappedTask);
    processNextAiRequest();
  });
}

function handleAiStatus(_req, res) {
  const statusReq = http.request(
    { hostname: '127.0.0.1', port: 11434, path: '/api/tags', method: 'GET', timeout: 4000 },
    (ollamaRes) => {
      let raw = '';
      ollamaRes.on('data', (c) => (raw += c));
      ollamaRes.on('end', () => {
        try {
          const data = JSON.parse(raw);
          const models = (data.models || []).map((m) => m.name || m.model);
          const hasQwen = models.some((m) => m.includes('qwen3.5:0.8b') || m.includes('qwen-vision'));
          sendJson(res, 200, {
            success: true,
            available: true,
            targetModelFound: hasQwen,
            recommendedModel: 'qwen3.5:0.8b',
            models,
            activeRequests: isAiRequestRunning ? 1 : 0,
          });
        } catch (e) {
          sendJson(res, 200, { success: false, available: true, error: 'Failed to parse Ollama tags' });
        }
      });
    }
  );

  statusReq.on('error', (err) => {
    sendJson(res, 200, {
      success: false,
      available: false,
      error: `Ollama is not responding at 127.0.0.1:11434 (${err.message})`,
      help: 'Run `ollama serve` and ensure `qwen3.5:0.8b` is installed via `ollama pull qwen3.5:0.8b`',
    });
  });

  statusReq.on('timeout', () => {
    statusReq.destroy();
    sendJson(res, 200, { success: false, available: false, error: 'Ollama status request timed out' });
  });

  statusReq.end();
}

async function handleAiChat(req, res) {
  try {
    const payload = await readJsonBody(req);
    const aiResult = await queueAiRequest(() => {
      return new Promise((resolve, reject) => {
        const postData = JSON.stringify(payload);
        const aiReq = http.request(
          {
            hostname: '127.0.0.1',
            port: 11434,
            path: '/api/chat',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(postData),
            },
            timeout: 120000,
          },
          (aiRes) => {
            let responseBody = '';
            aiRes.on('data', (chunk) => (responseBody += chunk));
            aiRes.on('end', () => {
              if (aiRes.statusCode >= 200 && aiRes.statusCode < 300) {
                try {
                  resolve({ statusCode: 200, body: JSON.parse(responseBody) });
                } catch (e) {
                  resolve({ statusCode: 200, body: responseBody });
                }
              } else {
                reject(new Error(`Ollama returned HTTP ${aiRes.statusCode}: ${responseBody}`));
              }
            });
          }
        );

        aiReq.on('error', (err) => reject(new Error(`Ollama connection error: ${err.message}`)));
        aiReq.on('timeout', () => {
          aiReq.destroy();
          reject(new Error('Ollama inference timed out after 120 seconds'));
        });
        aiReq.write(postData);
        aiReq.end();
      });
    });

    return sendJson(res, aiResult.statusCode, aiResult.body);
  } catch (err) {
    const statusCode = err.message.includes('busy') || err.message.includes('queue') ? 429 : 500;
    return sendJson(res, statusCode, { success: false, error: err.message });
  }
}

module.exports = {
  handleAiStatus,
  handleAiChat,
};
