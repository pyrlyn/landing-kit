---
title: Artifact gate
tags:
  - landing-kit
  - reference
---

# Artifact gate

The Node-only CLI supports the following (also available as named API exports):

```sh
landing-kit serve --dir ./dist --port 4173
landing-kit manifest --dir ./dist --out ./build/landing-proof.json --commit <full-40-hex-sha>
landing-kit verify --dir ./dist --manifest ./build/landing-proof.json --commit <full-40-hex-sha>
```

Manifest and verify require an existing output parent directory, an artifact containing `index.html`, and the same full lowercase commit SHA asserted by the trusted caller. The receipt is sorted and deterministic: version, commit, regular-file count, byte count, and exact relative path, size, SHA-256 for every file, including normal hidden and provider configuration files. Symlinks, malformed/traversing paths, directories outside root, special files, missing index, duplicate/unordered manifest entries, mismatched commits, extra/missing/changed bytes fail closed. Empty directories are not provider assets, so only file entries count. The receipt is atomic and outside the artifact (even when parent path is aliased by symlink).

The proof establishes byte/commit identity; it is not a signed attestation or proof that tests have run. A trusted workflow must generate it only after all checks pass and keep the artifact+receipt bound to that successful run, commit and attempt. It is not intended to defend against a hostile local process changing files at arbitrary moments; stop all rebuilds/asset writes before testing/hash/upload and verify again immediately before uploading.

The server serves existing output only, never builds or deploys. It refuses unsafe request paths, non-loopback host headers, mutating HTTP methods, symlink assets and directory listings. Local limited header modeling is documented in [integration](integration.md); deployed provider routing, TLS and response headers require separate approved preview verification.

Protocol:
1. Build final canonical config once; run static checks, full functional E2E and required visual comparisons on this directory. Preserve all actual results.
2. Write manifest outside directory after checks. Package exact bytes plus manifest, keep evidence screenshots/reports separate.
3. Verify source commit, same trusted workflow run/attempt and exact artifact identity; download immutable artifact by ID. Re-run verify after download and immediately before deployment.
4. On manual deployment use identical rule, no rebuilding or mutating assets after tests. If failed or missing proof, stop. Asset transfer integrity alone does not replace visual review or live preview checks.

See [CI](ci.md).
