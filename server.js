/**
 * DeepStudy Web Server, Authentication & Local AI Study Engine
 * Clean modular bootstrap serving HTTP & optional HTTPS screen-capture endpoints.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const { DATA_DIR, CERT_FILE, KEY_FILE, PORT, HTTPS_PORT } = require('./server/config');
const { handleRequest } = require('./server/router');
const { warmUpOcr } = require('./server/ocr');

warmUpOcr();

const server = http.createServer(handleRequest);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n==================================================`);
  console.log(`🚀 DeepStudy Server & Multi-User Auth Engine Running!`);
  console.log(`📡 Local:   http://localhost:${PORT}`);
  console.log(`🌐 Network: http://0.0.0.0:${PORT}`);
  console.log(`==================================================`);
});

if (fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE)) {
  try {
    const httpsServer = https.createServer(
      { key: fs.readFileSync(KEY_FILE), cert: fs.readFileSync(CERT_FILE) },
      handleRequest
    );
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`🔒 Secure HTTPS Server Running for Screen Capture!`);
      console.log(`📡 HTTPS Local:   https://localhost:${HTTPS_PORT}`);
      console.log(`🌐 HTTPS Network: https://192.168.1.12:${HTTPS_PORT}`);
      console.log(`==================================================\n`);
    });
  } catch (e) {
    console.warn('Could not start HTTPS server:', e.message);
  }
} else {
  console.log(`ℹ️ No SSL certificates found in ${DATA_DIR}. HTTPS server skipped.\n`);
}
