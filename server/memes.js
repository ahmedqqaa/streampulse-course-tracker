/**
 * DeepStudy MemeFocus Clips Library API
 */

const fs = require('fs');
const path = require('path');
const { BASE_DIR, sendJson } = require('./config');

const ALLOWED_EXT = new Set(['.mp4', '.webm', '.mov', '.gif', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav']);

function listBuiltInClips() {
  const clipDirs = [
    { dir: path.join(BASE_DIR, 'memefocus', 'sample-brainrot-clips'), prefix: '/memefocus/sample-brainrot-clips/' },
    { dir: path.join(BASE_DIR, 'assets', 'memes'), prefix: '/assets/memes/' },
  ];
  const clips = [];
  for (const entry of clipDirs) {
    try {
      if (!fs.existsSync(entry.dir)) continue;
      for (const fileName of fs.readdirSync(entry.dir)) {
        const ext = path.extname(fileName).toLowerCase();
        if (!ALLOWED_EXT.has(ext)) continue;
        const kind = ['.mp4', '.webm', '.mov'].includes(ext) ? 'video' : ['.mp3', '.wav'].includes(ext) ? 'audio' : 'image';
        clips.push({
          id: 'builtin_' + fileName.replace(/[^a-z0-9]/gi, '_'),
          name: fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          fileName,
          url: entry.prefix + encodeURIComponent(fileName),
          kind,
        });
      }
    } catch (e) {}
  }
  return clips;
}

function handleMemesRoute(_req, res) {
  return sendJson(res, 200, { success: true, clips: listBuiltInClips() });
}

module.exports = {
  listBuiltInClips,
  handleMemesRoute,
};
