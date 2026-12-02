const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const path   = require('node:path');
const express = require('express');

const corsModulePath = path.resolve(__dirname, '../src/middleware/cors.js');

// Load the CORS config fresh with a specific CLIENT_URL (read at require time).
const loadCorsConfig = (clientUrl) => {
  process.env.CLIENT_URL = clientUrl;
  delete require.cache[corsModulePath];
  return require(corsModulePath);
};

const withServer = async (app, fn) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

const buildApp = (mod) => {
  const app = express();
  app.use(mod.cors(mod.corsOptions));
  app.get('/ping', (req, res) => res.json({ ok: true }));
  return app;
};

const getAllowOrigin = async (baseUrl, origin) => {
  const res = await fetch(`${baseUrl}/ping`, {
    headers: origin ? { Origin: origin } : undefined,
  });
  return res.headers.get('access-control-allow-origin');
};

// ── CORS origin configuration ────────────────────────────────
test('cors: configured CLIENT_URL origin is allowed', async () => {
  const mod = loadCorsConfig('http://localhost:3000');
  assert.equal(mod.corsOptions.origin, 'http://localhost:3000');

  await withServer(buildApp(mod), async (baseUrl) => {
    const allowOrigin = await getAllowOrigin(baseUrl, 'http://localhost:3000');
    assert.equal(allowOrigin, 'http://localhost:3000');
  });
});

test('cors: a mismatched origin is not reflected (registration failure guard)', async () => {
  // Frontend runs on :3000; the old misconfiguration allowed :5173.
  const mod = loadCorsConfig('http://localhost:3000');

  await withServer(buildApp(mod), async (baseUrl) => {
    const allowOrigin = await getAllowOrigin(baseUrl, 'http://localhost:5173');
    // The server only ever reflects the configured origin (:3000), so a
    // request from :5173 would be blocked by the browser.
    assert.notEqual(allowOrigin, 'http://localhost:5173');
    assert.equal(allowOrigin, 'http://localhost:3000');
  });
});

test('cors: falls back to default CLIENT_URL when env is unset', async () => {
  delete process.env.CLIENT_URL;
  delete require.cache[corsModulePath];
  const mod = require(corsModulePath);
  assert.equal(mod.clientUrl, mod.DEFAULT_CLIENT_URL);
  assert.equal(mod.corsOptions.origin, mod.DEFAULT_CLIENT_URL);
});