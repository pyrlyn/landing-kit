---
title: Integration
tags:
  - landing-kit
  - guide
---

# Integration

The kit works with static Astro output, usually `dist` or `build/site`. Keep your existing package manager and pinned toolchain. Add `@pyrlyn/landing-kit` from a reviewed full commit of this repository, and pin `@playwright/test` to `1.66.1`. Generate the caller lockfile normally; use frozen install in CI. Do not use an unpinned branch or fabricate dependency integrity.

```json
{
  "devDependencies": {
    "@pyrlyn/landing-kit": "git+https://github.com/pyrlyn/landing-kit.git#<reviewed-full-sha>",
    "@playwright/test": "1.66.1"
  }
}
```

Minimal `playwright.config.mjs`, imported from the consuming repo:

```js
import { defineLandingConfig } from '@pyrlyn/landing-kit/playwright';

export default defineLandingConfig({
  artifactDir: process.env.LANDING_ARTIFACT_DIR ?? 'build/site',
  testDir: 'tests/e2e',
  rendererId: 'reviewed-linux-renderer-id',
  snapshotNamespace: 'production',
  functionalWidths: [320, 768],
});
```

`rendererId` names the verified baseline/compare environment, not a generic label or a substitute for version verification. Standard projects: desktop-light, desktop-dark, mobile-light, mobile-dark. Default `functionalMode: 'matrix'` runs all tests on those four projects; optional 320/768 functional projects omit tests marked `@visual`. If existing functional suites already iterate sizes/themes, choose `functionalMode: 'single'` and omit extra widths: visual-tagged tests run on four projects and other tests run once on `functional` at desktop/light. `testMatch` is optional. Build separate variants (e.g. closed vs signup enabled) in independent directories and use a separate `snapshotNamespace` for each. Caller decides actual product features and test expectations. Test sources, snapshots and test results must remain outside the artifact directory.

Mark visual tests with `@visual` in the title. Use caller Playwright fixtures:

```js
import { test, expect } from '@playwright/test';
import { guardExternalRequests } from '@pyrlyn/landing-kit/playwright';

test.beforeEach(async ({ context, baseURL }) => {
  await guardExternalRequests(context, baseURL);
});

test('home @visual', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('home.png', { fullPage: true });
});
```

The guard is mandatory in every caller test fixture (Playwright itself does not automatically apply it merely from configuration). It blocks non-loopback requests at context level; explicitly mocked caller `page.route` handlers take precedence. Use synthetic local fixtures for API, analytics or CAPTCHA values; never trigger real external communications. The helper is not a sandbox, so control redirect/service-worker/network behavior in tests. Service workers are blocked by default in the config. Self-host fonts/assets where possible. External fonts requiring test-only approved pinned local bytes must be checked by the caller and not redistributed in the public kit.

The webServer command starts the kit server on 127.0.0.1 using the already-built directory; it never invokes Astro or reuses an existing server. Supports file/directory-index and true 404 status with optional `404.html`, content types, HEAD, and a deliberately limited root-relative exact/wildcard `_headers` syntax (e.g. `/*` CSP).

Local header rules and their directives run in file order: `! Header-Name` removes the
current value (including a local default), and a following assignment can replace it.
Protocol framing and hop-by-hop headers cannot be set or removed. The exact provider
preview pattern `https://:version.:subdomain.workers.dev/*` is parsed and validated,
but its headers are never applied to loopback responses. Other host-rule syntax fails
closed. This is not provider emulation: do not infer Cloudflare rule precedence,
CDN caching, redirects, Workers, edge rules, analytics or protected/host-specific
header behaviour from loopback tests. Verify real redirects/headers/TLS on an approved
preview. Do not expect directory slash redirects from the local server.

See [visual baselines](visual-baselines.md), [artifact gate](artifact-gate.md), [CI](ci.md).
