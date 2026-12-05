import fs from 'node:fs';
import path from 'node:path';
import type { Hono } from 'hono';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves the compiled mobile web SPA (`apps/mobile/dist`) on the same origin as `/api/*`
 * so `pnpm start` delivers a single-origin, zero-proxy-error production bundle.
 */
export function registerStaticSpaMiddleware(app: Hono, mobileDistDir: string): void {
  const distDir = path.resolve(mobileDistDir);
  const indexPath = path.join(distDir, 'index.html');

  app.get('*', (c) => {
    const reqPath = c.req.path;
    if (reqPath.startsWith('/api/')) {
      return c.json({ error: 'API route not found', path: reqPath }, 404);
    }

    if (!fs.existsSync(indexPath)) {
      return c.json(
        {
          service: 'sonde-api',
          status: 'ok',
          hint: 'Run `pnpm build` to serve the unified SONDE mobile web UI from this origin.',
        },
        200
      );
    }

    const cleanRelative = reqPath.replace(/^\/+/, '');
    const candidate = cleanRelative ? path.resolve(distDir, cleanRelative) : indexPath;
    const isInsideDist = candidate === distDir || candidate.startsWith(`${distDir}${path.sep}`);

    if (isInsideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
      const isImmutableAsset = cleanRelative.startsWith('assets/');
      return new Response(fs.readFileSync(candidate), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return new Response(fs.readFileSync(indexPath), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}
