const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');

const root = __dirname;
const port = Number(process.env.PORT) || 8000;
const visitorFile = path.join(os.tmpdir(), `yugantar-visitors-${createHash('sha256').update(root).digest('hex').slice(0, 16)}.txt`);

function handleVisitorCount(request, response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST' || request.headers['x-yugantar-visit'] !== '1' ||
      (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin')) {
    response.writeHead(403).end(JSON.stringify({ error: 'Same-origin POST required' }));
    return;
  }
  try {
    const raw = fs.existsSync(visitorFile) ? fs.readFileSync(visitorFile, 'utf8').trim() : '3000';
    const counts = /^\d+$/.test(raw) ? { all: Number(raw), unique: Number(raw) } : JSON.parse(raw);
    if (!Number.isSafeInteger(counts.all) || !Number.isSafeInteger(counts.unique) || counts.unique < 3000 || counts.all < counts.unique) throw new Error('Invalid counter');
    const seen = /(?:^|;\s*)yugantar_seen=1(?:;|$)/.test(request.headers.cookie || '');
    const bot = /bot|crawler|spider|slurp|headless/i.test(request.headers['user-agent'] || '');
    if (!bot) {
      counts.all++;
      if (!seen) {
        counts.unique++;
        response.setHeader('Set-Cookie', 'yugantar_seen=1; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax');
      }
      fs.writeFileSync(visitorFile, JSON.stringify(counts), { mode: 0o600 });
    }
    response.end(JSON.stringify(counts));
  } catch (error) {
    console.error('Visitor counter unavailable:', error.message);
    response.writeHead(503).end(JSON.stringify({ error: 'Counter unavailable' }));
  }
}
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }

  if (pathname === '/api/visitor-count.php') {
    handleVisitorCount(request, response);
    return;
  }
  if (pathname.toLowerCase().endsWith('.php')) {
    response.writeHead(404).end('PHP is available on the hosted site only');
    return;
  }

  if (pathname === '/') pathname = '/index.html';
  const filePath = path.resolve(root, `.${pathname}`);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end('Not found');
      return;
    }

    response.writeHead(200, {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Content-Length': stats.size,
      'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Pragma': 'no-cache',
      'Expires': '0',
      'X-Content-Type-Options': 'nosniff'
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }

    fs.createReadStream(filePath).pipe(response);
  });
}).listen(port, '127.0.0.1', () => {
  console.log(`YUGANTAR preview: http://127.0.0.1:${port}/index.html (cache disabled)`);
});
