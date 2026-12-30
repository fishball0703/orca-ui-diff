# Running the regression suite

Use a logged-in macOS desktop with Node.js 24, npm and Xcode Command Line Tools (Git and `/usr/bin/python3`). The tests start loopback servers and exercise Chromium and the system WebKit via `osascript`. The two worker tests also need the Orca CLI.

From the repository root, run this in a shell with a writable `TMPDIR`. The subshell keeps the test data, browser download and npm dependencies outside the checkout. Keep `NODE_PATH` set so the test files can load Playwright and pngjs.

```sh
(
  set -eu
  run=$(mktemp -d "${TMPDIR%/}/ui-diff.XXXXXXXX")
  run=$(cd "$run" && pwd -P)
  echo "$run"
  export TMPDIR="$run/tmp" UI_DIFF_TMP="$run/tmp" UI_DIFF_HOME="$run/data"
  export NODE_PATH="$run/deps/node_modules" PLAYWRIGHT_BROWSERS_PATH="$run/browsers"
  export npm_config_cache="$run/npm-cache"
  mkdir -p "$TMPDIR" "$UI_DIFF_HOME" "$run/deps"
  npm install --prefix "$run/deps" --no-save --no-package-lock playwright@1.62.1 pngjs@7.0.0
  node "$NODE_PATH/playwright/cli.js" install chromium --only-shell
  node --test --test-concurrency=2 --test-reporter=tap tests/*.mjs tests/*.cjs
  "${ORCA_CLI_COMMAND:-orca}" plugin test . --json
)
```

Check the Node test totals for failures and unexpected skips, then verify both Orca worker tests pass. The printed directory is disposable once the commands finish. If the CLI is unavailable, omit the final command and report the worker tests as unverified.

## Optional Docker Desktop check

On macOS with Docker Desktop and a local image containing Node.js, run `node tools/docker-smoke.mjs node:22-alpine` with your own local image tag. Use the same writable temporary directory as above. The test uses the default local Docker Desktop engine. It only starts its fixture with `--pull=never`, a random loopback port and a read-only mount of a temporary project. It replaces its own container once to exercise port reuse and removes the fixture on exit.

The check covers verified discovery, a separate project's explicit confirmation, a single-route baseline, one known 80 × 40 change, an unchanged refresh, workspace restoration, a replacement container and three pages on one port with only one changed route. The host workspace callbacks are simulated. The Docker CLI, browser capture, image comparison and data store are real.

## Rebuild the viewer

From the repository root, run `node tools/sync-viewer.mjs` with Node.js 24. The script reads the bundled upstream viewer files in `tools/upstream` and the local changes in `tools`. It writes the generated assets in `panel` and `viewer`. You can also pass a separate output directory ending in `/panel`. Its sibling `viewer` directory will receive the matching viewer files. Installation uses the checked-in assets directly.
