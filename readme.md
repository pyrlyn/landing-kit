# Pyrlyn Landing Kit

Shared, artifact-only acceptance tools for Pyrlyn static Astro landings. One checked build, browser and reviewed visual baselines; deployment receives the **same verified bytes**. Site code, real test cases, snapshots, and secrets stay in the consuming repository.

- [Integration guide](docs/integration.md)
- [Visual baselines and pinned renderer](docs/visual-baselines.md)
- [Immutable artifact proof](docs/artifact-gate.md)
- [CI and manual deployment](docs/ci.md)
- [Obsidian vault index](docs/home.md)

## Quick start

Use the reviewed full Git commit of this repository as a dependency, and pin `@playwright/test` to **1.66.1** in your existing lockfile. No npm registry publication is required.

```sh
# After your ordinary frozen install, unit checks and canonical static build:
pnpm exec playwright test --update-snapshots=none
pnpm exec landing-kit manifest --dir build/site --out build/landing-proof.json --commit "$(git rev-parse HEAD)"
pnpm exec landing-kit verify --dir build/site --manifest build/landing-proof.json --commit "$(git rev-parse HEAD)"
```

The receipt is not a signature or an attestation that tests ran. Create it only after all mandatory checks pass in one trusted run. Deploy only the unchanged artifact, never rebuild after testing. Missing screenshots, failed comparison, missing browser or mismatched bytes stop deployment. See the guides for a minimal Playwright config, network guards, and the separate candidate-review process.

The kit is not a Cloudflare emulator or deployment tool. It has no account credentials, no provider API, no secret or real signup integration.

## Develop this kit

```sh
mise run check
```

The core Node tests exercise the CLI, byte manifests, static server, request guard and configuration contract without installing Playwright or launching a browser. Real browser/visual acceptance belongs to the consuming site and must be demonstrated separately.

The kit's [public CI](docs/ci.md#landing-kits-own-ci) also exercises the actual
Playwright configuration and failure modes on a synthetic scratch-only fixture
in the pinned official Linux renderer. That proof does not generate or approve
product baselines. Regenerate the CI workflows with `mise run ci:gen`; check
parity with `mise run ci:check`.
