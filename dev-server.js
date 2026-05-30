const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { loadEnv, getGeminiApiKey } = require('./lib/env');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

loadEnv();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

function mockRes(res) {
  let statusCode = 200;
  const headers = {};

  return {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(data) {
      headers['content-type'] = 'application/json; charset=utf-8';
      res.writeHead(statusCode, headers);
      res.end(JSON.stringify(data));
    },
    end(data) {
      res.writeHead(statusCode, headers);
      res.end(data);
    },
  };
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function serveStatic(req, res) {
  let pathname = new URL(req.url, `http://localhost:${PORT}`).pathname;
  if (pathname === '/') pathname = '/index.html';

  const filePath = path.join(ROOT, pathname);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://localhost:${PORT}`);

  if (pathname.startsWith('/api/')) {
    try {
      const handlerPath = path.join(ROOT, pathname.replace(/\/$/, '') + '.js');
      if (!fs.existsSync(handlerPath)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'API not found' }));
        return;
      }
      const handler = require(handlerPath);
      req.body = await readBody(req);
      await handler(req, mockRes(res));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`Dev server: http://localhost:${PORT}`);
  try {
    getGeminiApiKey();
  } catch (error) {
    console.warn(`Warning: ${error.message}`);
  }
});
