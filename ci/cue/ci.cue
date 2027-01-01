package ci

import (
	"github.com/pyrlyn/ci/pipeline"
	shared "github.com/pyrlyn/ci/steps"
)

// Unit and synthetic real-browser checks use the exact official amd64 renderer.
// No product snapshots, credentials or deployment are involved.
_browserImage: "mcr.microsoft.com/playwright@sha256:6e4815b5ff11cda4a541946976a4d75be8ad3aa034198628327e1e251067d79e"

workflows: ci: {
	name: "ci"
	on: {
		push: branches:      ["main"]
		pull_request: types: pipeline.#PullRequestTypes
		workflow_dispatch: {}
	}
	permissions: contents: "read"
	concurrency: pipeline.#Concurrency & {#prefix: "ci", #push: "ref"}
	jobs: {
		config: pipeline.#Generated
		test: {
			name:              "unit and synthetic browser gate"
			needs:             ["config"]
			"runs-on":         "ubuntu-24.04"
			"timeout-minutes": 15
			container: image: _browserImage
			defaults: run: shell: "bash"
			permissions: contents: "read"
			env: {
				PLAYWRIGHT_BROWSERS_PATH:         "/ms-playwright"
				PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1"
			}
			steps: [
				shared.#Checkout & {with: "persist-credentials": false},
				shared.#MiseInstall,
				{
					name: "Install locked dependencies without lifecycle scripts"
					run: """
						set -euo pipefail
						test "$(mise exec -- node --version)" = v24.24.0
						test "$(mise exec -- npm --version)" = 11.21.3
						mise exec -- npm ci --ignore-scripts --no-audit --no-fund
						"""
				},
				{name: "Node core and CLI checks", run: "mise exec -- npm run check"},
				{name: "Synthetic browser gate proof", run: "mise exec -- npm run test:browser-gate"},
			]
		}
		"manual-result": pipeline.#ManualResult & {needs: ["config", "test"]}
	}
}
