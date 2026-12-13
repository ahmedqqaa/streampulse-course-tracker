/**
 * DeepStudy Unified HTTP/HTTPS Request Router
 */

const { URL } = require('url');
const { getSessionUser, handleAuthRoutes } = require('./auth');
const { handleStateRoutes } = require('./storage');
const { handleYouTubeRoute } = require('./youtube');
const { handleAiStatus, handleAiChat } = require('./aiProxy');
const { handleOcrRequest } = require('./ocr');
const { handleMemesRoute } = require('./memes');
const { serveStaticFile } = require('./static');

async function handleRequest(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Permissions-Policy', 'display-capture=*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (pathname.startsWith('/api/auth/')) {
    const handled = await handleAuthRoutes(pathname, req, res);
    if (handled !== false) return;
  }

  if (pathname === '/api/user/state' || pathname === '/api/state') {
    const handled = await handleStateRoutes(pathname, req, res, getSessionUser);
    if (handled !== false) return;
  }

  if (pathname === '/api/fetch-youtube') return handleYouTubeRoute(parsedUrl, res);
  if (pathname === '/api/ai/status' && req.method === 'GET') return handleAiStatus(req, res);
  if (pathname === '/api/ai/chat' && req.method === 'POST') return handleAiChat(req, res);
  if (pathname === '/api/ai/ocr' && req.method === 'POST') return handleOcrRequest(req, res);
  if (pathname === '/api/memes' && req.method === 'GET') return handleMemesRoute(req, res);

  serveStaticFile(pathname, req, res);
}

module.exports = {
  handleRequest,
};
