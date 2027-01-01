// Synthetic, scratch-only proof of the actual shared Playwright configuration.
// Do not run with a product artifact or update product baselines here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir, mkdtemp, readdir, readFile, rename, rm, unlink, writeFile,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const rendererId = 'pw-1.66.1-noble-amd64-6e4815b5';
const expectedVersion = '1.66.1';
const chromiumVersion = '161.0.8219.4';
const moduleURL = new URL('../src/playwright.mjs', import.meta.url).href;
const playwright = join(root, 'node_modules', '@playwright', 'test', 'cli.js');
const kit = join(root, 'bin', 'landing-kit.mjs');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

assert.equal(process.platform, 'linux');
assert.equal(process.arch, 'x64');
assert.match(await readFile('/etc/os-release', 'utf8'), /^VERSION_CODENAME=noble$/m);
assert.equal(process.env.PLAYWRIGHT_BROWSERS_PATH, '/ms-playwright');
for (const name of ['@playwright/test', 'playwright', 'playwright-core']) {
  const metadata = JSON.parse(await readFile(require.resolve(name + '/package.json'), 'utf8'));
  assert.equal(metadata.version, expectedVersion, name);
}

const parent = join(root, 'test-results');
await mkdir(parent, { recursive: true });
const scratch = await mkdtemp(join(parent, 'kit-browser-proof-'));
const artifact = join(scratch, 'artifact');
const testDir = join(scratch, 'checks');
const goldens = join(testDir, '__screenshots__');
const reports = join(scratch, 'test-results', 'synthetic-contract');
const commit = 'a'.repeat(40); // Synthetic identity, never a deployment receipt.
const wrongCommit = 'b'.repeat(40);
const manifest = join(scratch, 'artifact-proof.json');
const index = join(artifact, 'index.html');

const html = color => '<!doctype html><html><head><meta charset="utf-8"><style>' +
  'html,body{margin:0}#tile{width:32px;height:32px;background:' + color +
  '}</style></head><body><div id="tile"></div></body></html>';

function run(label, args, message) {
  const result = spawnSync(process.execPath, args, {
    cwd: scratch,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
    timeout: 120_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null, label);
  const output = result.stdout + result.stderr;
  if (message) {
    assert.equal(result.status, 1, label + '\n' + output);
    assert.match(output, message, label);
    console.log(label + ': expected failure confirmed\n' + output);
  } else {
    assert.equal(result.status, 0, label + '\n' + output);
    console.log(label + ': passed\n' + output);
  }
}

const browser = (label, mode, extra = [], message) => run(label, [
  playwright, 'test', '--config', 'playwright.config.mjs', '--grep', '@visual',
  '--update-snapshots=' + mode, ...extra,
], message);
const verify = (label, revision, message) => run(label, [
  kit, 'verify', '--dir', artifact, '--manifest', manifest, '--commit', revision,
], message);

async function pngs(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const paths = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...await pngs(path));
    else if (entry.isFile() && entry.name.endsWith('.png')) paths.push(path);
  }
  return paths.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}

async function snapshots() {
  const result = new Map();
  for (const path of await pngs(goldens)) result.set(path, await readFile(path));
  return result;
}

try {
  await mkdir(artifact);
  await mkdir(testDir);
  await writeFile(index, html('#112233'));
  await writeFile(join(scratch, 'playwright.config.mjs'), [
    'import { defineLandingConfig } from ' + JSON.stringify(moduleURL) + ';',
    'export default defineLandingConfig({',
    '  artifactDir: "artifact", testDir: "checks", port: 4173,',
    '  rendererId: ' + JSON.stringify(rendererId) + ',',
    '  snapshotNamespace: "synthetic-contract",',
    '});',
    '',
  ].join('\n'));
  const visual = join(testDir, 'tile.spec.mjs');
  await writeFile(visual, [
    "import { test, expect } from '@playwright/test';",
    'import { guardExternalRequests } from ' + JSON.stringify(moduleURL) + ';',
    'test.beforeEach(async ({ context, baseURL }) => {',
    '  await guardExternalRequests(context, baseURL);',
    '});',
    "test('synthetic tile @visual', async ({ page, browser }) => {",
    '  expect(browser.version()).toBe(' + JSON.stringify(chromiumVersion) + ');',
    "  await page.goto('/');",
    "  await expect(page.locator('#tile')).toHaveScreenshot('tile.png');",
    '});',
    '',
  ].join('\n'));
  await writeFile(join(testDir, 'functional.spec.mjs'), [
    "import { test } from '@playwright/test';",
    "test('ordinary nonvisual case', () => {});",
    '',
  ].join('\n'));

  // Explicit scratch-only candidate creation; the normal gate always uses none.
  browser('Create synthetic golden candidates', 'all');
  const baseline = await snapshots();
  assert.equal(baseline.size, 4, 'expected four actual visual project snapshots');
  for (const project of ['desktop-light', 'desktop-dark', 'mobile-light', 'mobile-dark']) {
    const paths = [...baseline.keys()].filter(path => path.split(sep).includes(project));
    assert.equal(paths.length, 1, project);
    const path = paths[0];
    assert.ok(path.split(sep).includes(rendererId));
    assert.ok(path.split(sep).includes('linux-x64'));
    assert.ok(path.split(sep).includes('synthetic-contract'));
    console.log(project, 'golden SHA256', sha(baseline.get(path)));
  }

  // A successful compare is required after candidate generation.
  browser('Compare unchanged synthetic fixture', 'none');
  assert.deepEqual(await snapshots(), baseline);
  run('Create synthetic manifest', [
    kit, 'manifest', '--dir', artifact, '--out', manifest, '--commit', commit,
  ]);
  verify('Verify unchanged synthetic artifact', commit);
  verify('Reject wrong synthetic commit', wrongCommit, /Manifest commit differs from expected commit/);

  const missing = [...baseline.keys()].find(path => path.split(sep).includes('desktop-light'));
  assert.ok(missing);
  await unlink(missing);
  browser('Reject missing golden without updating it', 'none', ['--project=desktop-light'],
    /A snapshot doesn't exist/);
  const remaining = new Map(baseline);
  remaining.delete(missing);
  assert.deepEqual(await snapshots(), remaining, 'comparison regenerated a missing golden');
  // Keep the originally captured bytes for the next independent negative case.
  await writeFile(missing, baseline.get(missing));
  assert.deepEqual(await snapshots(), baseline);

  await writeFile(index, html('#aa8833'));
  browser('Reject changed pixels without updating goldens', 'none', ['--project=desktop-light'],
    /toHaveScreenshot/);
  assert.deepEqual(await snapshots(), baseline, 'comparison modified a golden');
  const diffPaths = (await pngs(reports)).filter(path => path.endsWith('-diff.png'));
  assert.equal(diffPaths.length, 1, 'expected an actual screenshot diff PNG');
  const diff = await readFile(diffPaths[0]);
  assert.ok(diff.length > 8);
  assert.deepEqual(diff.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  console.log('Actual synthetic screenshot diff', relative(scratch, diffPaths[0]), 'SHA256', sha(diff));
  verify('Reject changed synthetic artifact', commit, /Changed artifact file: index\.html/);

  // A functional-only suite cannot satisfy the visual gate.
  await rename(visual, visual + '.disabled');
  browser('Reject zero selected visual tests', 'none', [], /No tests found/i);
  assert.deepEqual(await snapshots(), baseline);
  console.log('Synthetic browser gate proof complete:', rendererId, chromiumVersion);
} finally {
  // All generated baselines and reports belong to this one synthetic scratch directory.
  await rm(scratch, { recursive: true, force: true });
}
