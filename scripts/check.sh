#!/bin/bash
# Every check a change has to pass, from a fresh clone or a working checkout.
# CI and the cloud Stop hook both run it, so it stays under two minutes; the
# slower `npm run test:playthrough` runs only in CI.
cd "$(dirname "$0")/.." || exit 1

failed=()
check() {
  echo "== $1"
  "${@:2}" || failed+=("$1")
}

# npm rewrites this file on every install, so an older one means the lockfile changed.
[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci || exit 1

can_open_browser() {
  node -e "import('./tests/browser/harness.mjs').then(async ({ launchChromium }) => (await launchChromium()).close())" 2>/dev/null
}
can_open_browser || npx playwright install --with-deps chromium

check 'unit tests' npm test
check 'headless delve' npm run -s test:headless -- --quiet
check 'build' npm run build
check 'browser tests' npm run -s test:browser

if [ ${#failed[@]} -gt 0 ]; then
  echo
  echo 'Failed checks:'
  printf -- '- %s\n' "${failed[@]}"
  exit 1
fi
echo 'All checks passed.'
