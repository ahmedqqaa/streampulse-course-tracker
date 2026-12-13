/**
 * DeepStudy YouTube Metadata & Timestamp Chapter Scraper
 */

const https = require('https');
const { URL } = require('url');
const { sendJson } = require('./config');

function formatSeconds(totalSec) {
  if (!totalSec || isNaN(totalSec)) return '00:00:00';
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function parseTimestamp(str) {
  if (!str) return 0;
  const parts = String(str).trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function parseChaptersFromDescription(desc) {
  if (!desc) return [];
  const chapters = [];
  const regex = /(?:\[|\(|\b)(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\)|\b)\s*[-:—]?\s*(.+)/;

  for (const rawLine of desc.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const cleaned = line.replace(/^[^\w\d\[\(]+/, '').trim();
    const match = cleaned.match(regex);
    if (match) {
      const timeStr = match[1];
      const title = match[2].trim().replace(/^[-:—\s]+/, '');
      chapters.push({
        id: 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        timeStr,
        title: title || `Chapter ${chapters.length + 1}`,
        timestampSeconds: parseTimestamp(timeStr),
        completed: false,
        completedAt: null,
      });
    }
  }
  chapters.sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  return chapters;
}

function fetchYouTubeDetails(videoUrl) {
  return new Promise((resolve, reject) => {
    let videoId = null;
    try {
      const u = new URL(videoUrl);
      if (u.hostname.includes('youtu.be')) videoId = u.pathname.slice(1).split(/[?#]/)[0];
      else if (u.searchParams.get('v')) videoId = u.searchParams.get('v');
      else if (u.pathname.includes('/embed/')) videoId = u.pathname.split('/embed/')[1].split(/[?#]/)[0];
    } catch (e) {
      if (/^[a-zA-Z0-9_-]{11}$/.test(videoUrl.trim())) videoId = videoUrl.trim();
    }

    if (!videoId) {
      return reject(new Error('Invalid YouTube URL or Video ID. Example: https://www.youtube.com/watch?v=...'));
    }

    const req = https.get(
      `https://www.youtube.com/watch?v=${videoId}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          const m = data.match(/ytInitialPlayerResponse\s*=\s*({.+?});(?:var|\s*<\/script>)/s);
          if (!m) {
            return reject(new Error('Could not parse YouTube video metadata. Video may be private or unavailable.'));
          }
          try {
            const playerResponse = JSON.parse(m[1]);
            const details = playerResponse.videoDetails || {};
            const durationSec = parseInt(details.lengthSeconds, 10) || 0;
            const description = details.shortDescription || '';
            const chapters = parseChaptersFromDescription(description);
            resolve({
              videoId,
              title: details.title || 'YouTube Course',
              durationSeconds: durationSec,
              durationFormatted: formatSeconds(durationSec),
              chaptersCount: chapters.length,
              chapters,
              descriptionPreview: description.slice(0, 400),
            });
          } catch (err) {
            reject(new Error('Failed to parse YouTube player response: ' + err.message));
          }
        });
      }
    );

    req.on('error', (err) => reject(new Error('Network error fetching YouTube: ' + err.message)));
    req.setTimeout(12000, () => {
      req.destroy();
      reject(new Error('YouTube request timed out'));
    });
  });
}

async function handleYouTubeRoute(parsedUrl, res) {
  const videoUrl = parsedUrl.searchParams.get('url');
  if (!videoUrl) return sendJson(res, 400, { error: 'Missing "url" query parameter' });
  try {
    const result = await fetchYouTubeDetails(videoUrl);
    return sendJson(res, 200, { success: true, ...result });
  } catch (err) {
    return sendJson(res, 422, { success: false, error: err.message });
  }
}

module.exports = {
  fetchYouTubeDetails,
  handleYouTubeRoute,
};
