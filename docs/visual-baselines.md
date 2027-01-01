---
title: Visual baselines
tags:
  - landing-kit
  - guide
---

# Visual baselines

A capture is not a verified visual baseline. Each project owns reviewed snapshots of actual built pages, never this public kit.

- Pin `@playwright/test@1.66.1` exactly, and use the matching bundled Chromium package revision. Choose and verify a reproducible Linux OS/renderer image by immutable digest (or an equivalently pinned environment with exact browser, fonts and OS). No container tag is assumed or provided by this kit. Verify the selected image exists and matches the Playwright version before using it. [Official Playwright Docker guidance](https://playwright.dev/docs/docker) requires version alignment.
- Use the **same** pinned Linux renderer for baseline generation and normal comparison; save actual browser version, platform, arch, OS/image digest and package lock in review evidence. A caller-provided rendererId identifies the reviewed environment; the kit records the metadata and includes platform/arch in snapshot paths, but cannot independently attest the OS image digest or prove the browser executable was not overridden. A rolling system Chrome or screenshots from macOS are not interchangeable with pinned Linux Chromium.
- Common viewports: 1440×900 and 390×844 in light/dark; optional functional 320×740 and 768×1024. Device scale 1, locale en-US, UTC, reduced motion, CSS screenshot scale, stopped animations/caret. Wait for fonts/local assets and stable UI state, use actual content with deterministic test fixtures, no misleading masks. Exact pixel differences fail by default; keep visual assertions explicit on every supported critical page/state.
- Snapshot path includes renderer, platform/arch, variant namespace, project and test file. Unrelated product snapshots never leave the site repository.
- Normal test runs use `--update-snapshots=none` and require existing reviewed files. Missing baseline or browser, different visual output, failed tests or failed assets stop the gate.

## Candidate review

Only an explicitly requested candidate-generation run can update snapshots. On the reviewed, pinned renderer, build the intended variant and run `playwright test --grep @visual --update-snapshots=all`. Capture the actual generated PNGs and review changes side-by-side with the design, compare every supported route and critical interaction, include renderer/commit and actual dimensions. Approve concrete differences before committing these files. This is not a deployment or a normal CI command. After review, rerun `playwright test --update-snapshots=none` against the same source/config and renderer; all compares must pass before the artifact gate.

No automatic baseline update, broad visual masking, or claims of test success from generated screenshots. If browser provisioning or renderer verification is blocked, report that rather than fabricating results.

See [integration](integration.md) and [CI](ci.md).
