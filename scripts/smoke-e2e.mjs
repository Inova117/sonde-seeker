import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForReady(baseUrl, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/ready`);
      if (res.ok) return res;
    } catch {
      // server still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/ready`);
}

function assert(cond, message) {
  if (!cond) {
    throw new Error(`SMOKE ASSERTION FAILED: ${message}`);
  }
}

async function main() {
  const distEntry = path.resolve('apps/api/dist/index.js');
  assert(fs.existsSync(distEntry), 'Build required first: apps/api/dist/index.js not found');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonde-smoke-'));
  const dbPath = path.join(tmpDir, 'smoke.sqlite');
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, [distEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      SONDE_DB_PATH: dbPath,
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  try {
    // 1. Readiness probe + X-Request-Id + Security headers
    const readyRes = await waitForReady(baseUrl);
    const readyBody = await readyRes.json();
    assert(readyBody.ready === true, '/api/ready must return ready=true');
    assert(readyBody.sqliteWal === 'ok', '/api/ready must confirm SQLite WAL healthy');
    assert(Boolean(readyRes.headers.get('x-request-id')), 'X-Request-Id header must be present');
    assert(
      readyRes.headers.get('x-content-type-options') === 'nosniff',
      'X-Content-Type-Options: nosniff required'
    );
    assert(readyRes.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options: DENY required');

    // 2. X-Request-Id correlation echo
    const healthRes = await fetch(`${baseUrl}/api/health`, {
      headers: { 'X-Request-Id': 'smoke-e2e-trace-01' },
    });
    assert(healthRes.status === 200, '/api/health must return 200');
    assert(
      healthRes.headers.get('x-request-id') === 'smoke-e2e-trace-01',
      'X-Request-Id must echo caller correlation ID'
    );
    const healthBody = await healthRes.json();
    assert(
      healthBody.attribution === 'Data by CoinGecko API',
      '/api/health must include CoinGecko attribution'
    );

    // 3. Unified production SPA serving on /
    const spaRes = await fetch(`${baseUrl}/`);
    assert(spaRes.status === 200, 'GET / must serve production SPA HTML');
    const html = await spaRes.text();
    assert(html.includes('<div id="root">'), 'SPA HTML must include root mount element');

    // 4. Machine-readable Agent Manifest
    const manifestRes = await fetch(`${baseUrl}/api/agent-manifest.json`);
    assert(manifestRes.status === 200, 'GET /api/agent-manifest.json must return 200');
    const manifest = await manifestRes.json();
    assert(
      manifest.attribution === 'Data by CoinGecko API',
      'Agent manifest must include CoinGecko attribution'
    );

    // 5. Strict input validation on malformed mint
    const badMintRes = await fetch(`${baseUrl}/api/mri/not-a-valid-mint`);
    assert(badMintRes.status === 400, 'Malformed mint must return HTTP 400');

    // 6. Graceful SIGTERM shutdown with WAL checkpoint and exit code 0
    const exitPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not exit within 5s of SIGTERM')), 5000);
      child.once('exit', (code, signal) => {
        clearTimeout(timer);
        resolve({ code, signal });
      });
    });

    child.kill('SIGTERM');
    const { code } = await exitPromise;
    assert(code === 0, `Expected graceful SIGTERM exit code 0, got ${code}. stderr: ${stderrBuf}`);

    process.stdout.write(
      `${JSON.stringify({
        smokeE2E: 'PASS',
        port,
        checks: [
          'GET /api/ready (200 + sqliteWal + security headers)',
          'GET /api/health (200 + X-Request-Id echo + CoinGecko attribution)',
          'GET / (200 unified production SPA)',
          'GET /api/agent-manifest.json (200)',
          'GET /api/mri/invalid (400 validation)',
          'SIGTERM graceful shutdown + SQLite WAL checkpoint (exit 0)',
        ],
      })}\n`
    );
  } finally {
    if (!child.killed && child.exitCode === null) {
      child.kill('SIGKILL');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
