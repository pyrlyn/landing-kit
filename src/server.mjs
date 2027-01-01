import { createServer, validateHeaderValue } from 'node:http';
import { constants } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { artifactRoot, regularEntry, safeAssetPath } from './artifact.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.mp4': 'video/mp4',
};
const RESERVED = new Set(['_headers', '_redirects', '_worker.js', '_routes.json']);
const PREVIEW_HOST_RULE = 'https://:version.:subdomain.workers.dev/*';
const HOP = /^(?:connection|content-length|transfer-encoding|keep-alive|upgrade|proxy-authenticate|proxy-authorization|te|trailer)$/i;

function pathname(url) {
  const raw = String(url ?? '').split('?')[0];
  if (!raw.startsWith('/') || raw.startsWith('//')) throw new Error('Invalid request path');
  const decoded = decodeURIComponent(raw);
  if (decoded.includes('\\') || decoded.includes('//') || /[\x00-\x1f\x7f]/u.test(decoded)) throw new Error('Invalid request path');
  const path = decoded.slice(1).replace(/\/$/, '');
  if (path) safeAssetPath(path);
  return path;
}

async function lookup(root, path) {
  try {
    return await regularEntry(root, path);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

async function headerRules(root) {
  const entry = await lookup(root, '_headers');
  if (!entry) return [];
  if (!entry.info.isFile()) throw new Error('_headers must be a regular file');
  const rules = [];
  let current;
  for (const line of (await readFile(entry.file, 'utf8')).split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      // Recognize only this provider preview rule; never match it on loopback.
      if (line === PREVIEW_HOST_RULE) {
        current = { pattern: null, headers: [] };
        rules.push(current);
        continue;
      }
      // Local subset: root-relative exact paths and * wildcard, no other host rules.
      if (!line.startsWith('/') || /[:?#\\]/.test(line) || line.includes('//')) throw new Error('Unsupported local _headers path');
      const pattern = line.replace(/[|\\{}()[\]^$+?.]/g, '\\$&').replace(/\*/g, '.*');
      current = { pattern: new RegExp('^' + pattern + '$'), headers: [] };
      rules.push(current);
      continue;
    }
    const directive = line.trim();
    const removal = directive.match(/^! ([!#$%&'*+.^_`|~0-9A-Za-z-]+)$/);
    if (removal) {
      if (!current || HOP.test(removal[1])) throw new Error('Unsupported local _headers entry');
      current.headers.push([removal[1], null]);
      continue;
    }
    const match = directive.match(/^([!#$%&'*+.^_`|~0-9A-Za-z-]+):\s*(.*)$/);
    if (!current || directive.startsWith('!') || !match || HOP.test(match[1])) {
      throw new Error('Unsupported local _headers entry');
    }
    // Validate skipped preview directives too, rather than silently accepting malformed values.
    try { validateHeaderValue(match[1], match[2]); }
    catch { throw new Error('Unsupported local _headers entry'); }
    current.headers.push([match[1], match[2]]);
  }
  return rules;
}

async function sendFile(req, res, entry, status, requestPath, rules) {
  const handle = await open(entry.file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error('Invalid static asset');
    res.statusCode = status;
    res.setHeader('Content-Type', MIME[extname(entry.file).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Content-Length', info.size);
    res.setHeader('Cache-Control', 'no-store');
    for (const rule of rules) if (rule.pattern?.test(requestPath)) {
      for (const [key, value] of rule.headers) {
        if (value === null) res.removeHeader(key);
        else res.setHeader(key, value);
      }
    }
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = handle.createReadStream({ autoClose: false });
    await new Promise((resolve, reject) => {
      stream.once('error', reject);
      res.once('close', () => { stream.destroy(); resolve(); });
      res.once('finish', resolve);
      stream.pipe(res);
    });
  } finally { await handle.close(); }
}

export async function createArtifactServer(dir) {
  const root = await artifactRoot(dir);
  const index = await regularEntry(root, 'index.html');
  if (!index.info.isFile()) throw new Error('Artifact index.html must be a regular file');
  const rules = await headerRules(root);
  const server = createServer(async (req, res) => {
    let path;
    try { path = pathname(req.url); }
    catch { res.writeHead(400).end('Invalid path'); return; }
    try {
      const port = server.address()?.port;
      if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) {
        res.writeHead(403).end('Local host only'); return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return;
      }
      if (path && path.split('/').some(part => RESERVED.has(part.toLowerCase()) ||
        (part.startsWith('.') && part !== '.well-known'))) {
        res.writeHead(404).end(); return;
      }
      const requestPath = '/' + path + (path && String(req.url).split('?')[0].endsWith('/') ? '/' : '');
      let entry = await lookup(root, path || 'index.html');
      if (entry?.info.isDirectory()) entry = await lookup(root, path + '/index.html');
      if (entry?.info.isFile()) { await sendFile(req, res, entry, 200, requestPath, rules); return; }
      const missing = await lookup(root, '404.html');
      if (missing?.info.isFile()) { await sendFile(req, res, missing, 404, requestPath, rules); return; }
      res.writeHead(404).end('Not found');
    } catch {
      if (!res.headersSent) res.writeHead(403).end('Unsafe or unavailable asset');
      else res.destroy();
    }
  });
  return server;
}

export async function listenArtifact(dir, port) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
  const server = await createArtifactServer(dir);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}
