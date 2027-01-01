# AGENTS.md

This repository is the public shared landing validation kit. Follow the [Pyrlyn organization policy index](https://github.com/pyrlyn/.github/blob/main/docs/Home.md), [engineering profiles](https://github.com/pyrlyn/.github/blob/main/docs/profiles/index.md), and any higher instructions. Do not silently relax organization safety or required checks. Work in a separate branch/worktree; changes after initial bootstrap go through ordinary pull requests. Never use paid private CI, new tokens, production deployment, or npm publication without explicit maintainer authorization.

## Scope and verification

- Keep the API small: artifact server, deterministic Playwright config, external-request guard, manifest/verify CLI. Product URLs, brand files, snapshots, fixtures and credentials remain in their repositories, especially private ones.
- The server only serves existing static files on loopback. Do not rebuild, execute site code on the server, accept traversal/symlinks, or claim to emulate a provider.
- Real browser baselines must use the same verified pinned renderer as comparisons. Never generate or update baselines silently, suppress failures, mask actual regressions, or fabricate screenshots. Never send real email, subscribe, use a real CAPTCHA, or reach live APIs in automated tests.
- Test the exact final build variant that will be uploaded. Keep the proof outside the deploy directory. A manifest alone is not a test attestation: the ordinary workflow must gate proof creation/transport on actual passing checks.
- Run `mise run check` (or its Node equivalent `npm run check`) for changes; add negative checks for security boundaries and artifact identity. Report missing browser or incomplete native evidence honestly.
- Change CI in `ci/cue`, regenerate with `mise run ci:gen` and verify parity
  with `mise run ci:check`. The synthetic browser proof runs in the pinned
  official renderer from CUE; it never captures or updates a product baseline.

## Documentation

The root is an Obsidian vault with lowercase Markdown notes in `docs/`, YAML title/tags frontmatter, relative Markdown links, and a linked [docs/home.md](docs/home.md) index. Update corresponding notes with behavior changes. `AGENTS.md` is the technical filename exception; the readme is `readme.md`. Keep credentials, private notes, and private product data out of this public repository.
