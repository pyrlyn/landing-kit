import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, realpath, readdir, open, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve, relative, dirname, basename, join, sep, isAbsolute } from 'node:path';

const SHA = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SCHEMA = 1;

export function requireCommit(commit) {
  if (typeof commit !== 'string' || !COMMIT.test(commit)) throw new Error('Expected a full lowercase 40-character Git commit');
  return commit;
}

export function safeAssetPath(path) {
  if (typeof path !== 'string' || !path || path.includes('\\') || /[\x00-\x1f\x7f]/u.test(path)
      || path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Invalid asset path');
  }
  return path;
}

function isWithin(root, child) {
  const rel = relative(root, child);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
}

export async function artifactRoot(dir) {
  if (typeof dir !== 'string' || !dir) throw new Error('Artifact directory is required');
  const absolute = resolve(dir);
  const info = await lstat(absolute);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Artifact root must be a real directory');
  return realpath(absolute);
}

export async function regularEntry(root, assetPath) {
  const parts = safeAssetPath(assetPath).split('/');
  let file = root;
  for (let i = 0; i < parts.length; i++) {
    file = join(file, parts[i]);
    const info = await lstat(file);
    if (info.isSymbolicLink() || (!info.isDirectory() && !info.isFile())
        || (i < parts.length - 1 && !info.isDirectory())) {
      throw new Error('Invalid non-regular asset: ' + assetPath);
    }
    if (i === parts.length - 1) return { file, info };
  }
  throw new Error('Missing asset path');
}

async function digestFile(file) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const before = await handle.stat();
    if (!before.isFile()) throw new Error('Non-regular asset');
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false })) {
      size += chunk.length;
      hash.update(chunk);
    }
    const after = await handle.stat();
    if (before.size !== size || before.size !== after.size || before.mtimeMs !== after.mtimeMs
      || before.ctimeMs !== after.ctimeMs || before.ino !== after.ino) {
      throw new Error('Asset changed during hashing');
    }
    return { size, sha256: hash.digest('hex') };
  } finally { await handle.close(); }
}

async function collect(root) {
  const paths = [];
  async function walk(dir, prefix = '') {
    for (const name of (await readdir(dir)).sort()) {
      const path = safeAssetPath(prefix + name);
      const file = join(dir, name);
      const info = await lstat(file);
      if (info.isSymbolicLink()) throw new Error('Symlink in artifact: ' + path);
      if (info.isDirectory()) await walk(file, path + '/');
      else if (info.isFile()) paths.push(path);
      else throw new Error('Non-regular asset: ' + path);
    }
  }
  await walk(root);
  if (!paths.includes('index.html')) throw new Error('Artifact must contain index.html');
  const files = [];
  for (const path of paths.sort()) {
    const { file, info } = await regularEntry(root, path);
    if (!info.isFile()) throw new Error('Asset changed type: ' + path);
    files.push({ path, ...await digestFile(file) });
  }
  return files;
}

export async function createManifest(dir, commit) {
  requireCommit(commit);
  const files = await collect(await artifactRoot(dir));
  return {
    schemaVersion: SCHEMA,
    commit,
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.size, 0),
    files,
  };
}

function validateManifest(data) {
  if (!data || data.schemaVersion !== SCHEMA || !Array.isArray(data.files)) throw new Error('Invalid manifest schema');
  requireCommit(data.commit);
  const files = [];
  let previous = '';
  for (const item of data.files) {
    const path = safeAssetPath(item?.path);
    if (path <= previous || !Number.isSafeInteger(item.size) || item.size < 0
        || typeof item.sha256 !== 'string' || !SHA.test(item.sha256)) {
      throw new Error('Invalid or unordered manifest entry');
    }
    previous = path;
    files.push({ path, size: item.size, sha256: item.sha256 });
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (!files.some(f => f.path === 'index.html') || data.fileCount !== files.length
    || !Number.isSafeInteger(totalBytes) || data.totalBytes !== totalBytes) throw new Error('Invalid manifest counts');
  return { schemaVersion: SCHEMA, commit: data.commit, fileCount: files.length, totalBytes, files };
}

async function receiptPath(root, output) {
  if (typeof output !== 'string' || !output) throw new Error('Manifest path is required');
  const absolute = resolve(output);
  // Resolve the parent to catch symlinked paths that point into the artifact.
  const parent = await realpath(dirname(absolute));
  const file = join(parent, basename(absolute));
  if (isWithin(root, file)) throw new Error('Manifest must be outside the artifact');
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('Manifest must be a regular file');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return file;
}

export async function writeManifest(dir, output, commit) {
  const root = await artifactRoot(dir);
  const target = await receiptPath(root, output);
  const manifest = await createManifest(root, commit);
  const tmp = target + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(tmp, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(tmp, target);
  } catch (error) {
    await unlink(tmp).catch(() => {});
    throw error;
  }
  return manifest;
}

export async function verifyManifest(dir, input, commit) {
  requireCommit(commit);
  const root = await artifactRoot(dir);
  const target = await receiptPath(root, input);
  const expected = validateManifest(JSON.parse(await readFile(target, 'utf8')));
  if (expected.commit !== commit) throw new Error('Manifest commit differs from expected commit');
  const actual = await createManifest(root, commit);
  const known = new Map(expected.files.map(f => [f.path, f]));
  for (const file of actual.files) {
    const before = known.get(file.path);
    if (!before) throw new Error('Extra artifact file: ' + file.path);
    if (before.size !== file.size || before.sha256 !== file.sha256) throw new Error('Changed artifact file: ' + file.path);
    known.delete(file.path);
  }
  if (known.size) throw new Error('Missing artifact files: ' + [...known.keys()].join(', '));
  return actual;
}
