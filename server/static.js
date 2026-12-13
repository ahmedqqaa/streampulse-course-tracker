/**
 * DeepStudy Static File Server & HTML Partial Assembler
 */

const fs = require('fs');
const path = require('path');
const { BASE_DIR, MIME_TYPES } = require('./config');

function resolveHtmlIncludes(htmlContent, depth = 0) {
  if (depth > 3) return htmlContent;
  return htmlContent.replace(/<!--\s*@include\s+([^\s]+)\s*-->/g, (_m, relPath) => {
    const resolved = path.resolve(BASE_DIR, relPath);
    if (!resolved.startsWith(BASE_DIR + path.sep) && resolved !== BASE_DIR) return '';
    try {
      if (fs.existsSync(resolved)) {
        return resolveHtmlIncludes(fs.readFileSync(resolved, 'utf-8'), depth + 1);
      }
    } catch (e) {}
    return '';
  });
}

function serveHtmlEntry(res) {
  const entryPath = path.join(BASE_DIR, 'index.html');
  fs.readFile(entryPath, 'utf-8', (err, rawHtml) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }
    const compiled = resolveHtmlIncludes(rawHtml);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.end(compiled);
  });
}

function serveStaticFile(pathname, req, res) {
  let reqPath = decodeURI(pathname);
  if (reqPath === '/' || reqPath === '' || reqPath === '/index.html') {
    return serveHtmlEntry(res);
  }

  const filePath = path.join(BASE_DIR, reqPath);
  if (!filePath.startsWith(BASE_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      return serveHtmlEntry(res);
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    const range = req.headers.range;
    if (range && (contentType.startsWith('video/') || contentType.startsWith('audio/'))) {
      const total = stats.size;
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      if (!isNaN(start) && start < total) {
        const clampedEnd = Math.min(end, total - 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${clampedEnd}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': clampedEnd - start + 1,
          'Content-Type': contentType,
        });
        fs.createReadStream(filePath, { start, end: clampedEnd }).pipe(res);
        return;
      }
    }

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Server Error');
      } else {
        res.writeHead(200, {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        });
        res.end(content);
      }
    });
  });
}

module.exports = {
  resolveHtmlIncludes,
  serveStaticFile,
};
