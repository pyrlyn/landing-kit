import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLAYWRIGHT_VERSION = '1.66.1';

const presets = [
  ['desktop', { width: 1440, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
];
const extra = new Map([[320, {width:320,height:740}], [768, {width:768,height:1024}]]);
const token = /^[a-z0-9][a-z0-9._-]{0,79}$/;

function literal(value) {
  if (typeof value !== 'string' || /[\x00\r\n]/.test(value)) throw new Error('Invalid command path');
  if (process.platform === 'win32') {
    // cmd.exe expands metacharacters even in quoted strings. Fail closed instead of guessing.
    if (/["%!^&|<>]/.test(value)) throw new Error('Unsupported Windows command path');
    return '"' + value + '"';
  }
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

export function defineLandingConfig({
  artifactDir, testDir = 'tests/e2e', port = 4173, rendererId,
  functionalWidths = [], functionalMode = 'matrix', snapshotNamespace = 'default', testMatch,
} = {}) {
  if (typeof artifactDir !== 'string' || !artifactDir) throw new Error('An already-built artifactDir is required');
  if (typeof rendererId !== 'string' || !token.test(rendererId)) throw new Error('A reviewed rendererId is required');
  if (typeof snapshotNamespace !== 'string' || !token.test(snapshotNamespace)) throw new Error('Invalid snapshot namespace');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  if (!Array.isArray(functionalWidths) || functionalWidths.some(width => !extra.has(width))) {
    throw new Error('Optional functional widths are 320 and 768; 390 and 1440 are always included');
  }
  if (!['matrix','single'].includes(functionalMode) || (functionalMode === 'single' && functionalWidths.length)) {
    throw new Error('functionalMode must be matrix or single; single does not take extra widths');
  }
  if (typeof testDir !== 'string' || !testDir) throw new Error('Invalid testDir');
  const artifact = resolve(artifactDir);
  const outputDir = 'test-results/' + snapshotNamespace;
  for (const path of [testDir, outputDir]) {
    const rel = relative(artifact, resolve(path));
    if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) {
      throw new Error('Test sources, snapshots and results must be outside the artifact');
    }
  }
  const baseURL = 'http://127.0.0.1:' + port;
  const local = [
    ...presets.map(([name, viewport]) => ({name, viewport, visual: true})),
    ...[...new Set(functionalWidths)].map(width => ({name: 'functional-' + width, viewport: extra.get(width), visual:false})),
  ];
  const projects = local.flatMap(({name, viewport, visual}) => ['light','dark'].map(colorScheme => ({
    name: name + '-' + colorScheme,
    use: { viewport, colorScheme },
    ...(visual ? (functionalMode === 'single' ? {grep: /@visual/} : {}) : {grepInvert: /@visual/}),
  })));
  if (functionalMode === 'single') projects.push({
    name:'functional', use:{viewport:presets[0][1],colorScheme:'light'}, grepInvert:/@visual/,
  });
  const bin = fileURLToPath(new URL('../bin/landing-kit.mjs', import.meta.url));
  return {
    testDir,
    ...(testMatch === undefined ? {} : {testMatch}),
    forbidOnly: true,
    workers: 2,
    retries: 0,
    updateSnapshots: 'none',
    reporter: 'list',
    outputDir,
    metadata: {landingKitRenderer: rendererId, playwrightVersion: PLAYWRIGHT_VERSION, platform: process.platform, arch: process.arch},
    use: {
      baseURL,
      browserName: 'chromium',
      headless: true,
      locale: 'en-US',
      timezoneId: 'UTC',
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      screenshot: 'only-on-failure',
      trace: 'retain-on-failure',
    },
    expect: {
      toHaveScreenshot: {animations: 'disabled', caret: 'hide', scale: 'css', maxDiffPixels: 0},
    },
    snapshotPathTemplate: `{testDir}/__screenshots__/${rendererId}/${process.platform}-${process.arch}/${snapshotNamespace}/{projectName}/{testFilePath}/{arg}{ext}`,
    projects,
    webServer: {
      command: [literal(process.execPath), literal(bin), 'serve', '--dir', literal(artifact), '--port', String(port)].join(' '),
      url: baseURL + '/',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  };
}

// Tests install this in beforeEach before explicit synthetic page.route mocks.
// It is not a security sandbox or blanket permission to send external requests.
export async function guardExternalRequests(context, baseURL) {
  const url = new URL(baseURL);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error('Guard requires the artifact server loopback URL');
  await context.route('**/*', async route => {
    const request = new URL(route.request().url());
    if (request.origin === url.origin) await route.continue();
    else await route.abort('blockedbyclient');
  });
}
