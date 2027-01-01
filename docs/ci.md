---
title: CI and manual deployment
tags:
  - landing-kit
  - guide
---

# CI and manual deployment

Prefer one fixed repo-owned `mise run predeploy` entry point. The existing [pyrlyn/ci](https://github.com/pyrlyn/ci) CUE workflow remains responsible for standard runner setup, orchestration, and verified artifact transport. Do not duplicate a provider/deployment service in this kit.

Site-owned predeploy order:

1. Frozen dependency install with exact existing mise pins; validate CUE-generated YAML and any lint/types/unit tests.
2. Prepare the **final** intended public configuration, including generated headers/precompression and actual signup-enabled/disabled state. Build once.
3. Run static link/route/check policy and all functional Playwright E2E against that directory, plus mandatory reviewed visual comparisons on the pinned renderer. Do not let a Playwright webServer rebuild it. No real subscription/CAPTCHA, no external traffic beyond approved fixtures.
4. If all pass, `landing-kit manifest` to a path outside the artifact, then `landing-kit verify`. Preserve logs and actual screenshot reports separately for review, not as deploy assets.
5. In public repository CI, give the build job only read permissions, no Cloudflare secret or OIDC; upload the exact directory and sidecar manifest with the same-run commit/attempt/immutable artifact ID. A separate authorized deployment job downloads that artifact by ID, confirms same-run identity, then verifies bytes before calling the existing reviewed provider workflow. The verifier is Node-only; use the same exact reviewed kit commit and `node <kit-checkout>/bin/landing-kit.mjs verify ...` if the deploy job has no site dependencies. Never rebuild in the deployment job. Keep normal PR checks and deploy jobs fail-closed; skipped tests are not a pass.
6. In private repositories without approved free CI, run this locally in the same verified environment, retain the exact receipt and artifact, and verify before the existing manual deploy. Do not enable a paid runner/account or issue a token.

The existing Cloudflare static Worker workflow and public documentation preview broker are different consumers with distinct routing/security contracts. Do not switch hosting, reuse the public-only PR broker for private Astro sites, or print secrets. Preserve DNS/mail/other provider settings. Any actual preview/production action is separate owner-approved scope, with live route/asset/TLS/receipt checks afterward.

For first rollout, pilot one public landing through an ordinary reviewed PR. Test a changed file, missing file, extra file, wrong commit/attempt and missing screenshot as explicit failing cases. Roll out incrementally; keep existing working callers compatible. See [artifact gate](artifact-gate.md) and [visual baselines](visual-baselines.md).

## Landing Kit's own CI

The kit has independent public PR and main-push CI generated with the pinned
[pyrlyn/ci](https://github.com/pyrlyn/ci) CUE module. Edit `ci/cue` sources and
run `mise run ci:gen` followed by `mise run ci:check`; never edit generated
YAML alone. The PR/push check jobs use read-only repository permissions.

The unit/browser job installs exact Node 24.24.0 / npm 11.21.3 and the frozen npm
lockfile without lifecycle scripts, then runs `npm run check` and the synthetic
browser contract proof (`npm run test:browser-gate`). This proof runs only
inside the official Playwright 1.66.1 Ubuntu Noble amd64 image pinned by
digest in CUE (renderer ID `pw-1.66.1-noble-amd64-6e4815b5`). It deliberately
creates golden candidates in an isolated synthetic scratch directory, checks
the unchanged fixture with snapshot updates disabled, and demonstrates that
missing golden files, changed screenshots, zero selected visual tests and
wrong/changed artifact manifests fail. It checks an actual screenshot diff
and confirms that normal comparisons never change the golden files.

No product source, baseline, API, credentials, provider or deployment is
involved. Passing this synthetic proof is evidence for the kit's gate, not
visual acceptance of any consuming product. Product snapshot creation and
review remain a separate, explicit task.
