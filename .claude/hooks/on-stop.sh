#!/bin/bash
# .claude/hooks/on-stop.sh
# Only do this in a cloud session
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2
# The quick tests for what changed, and the build. A full run,
# scripts/check.sh, happens only when the owner asks for one.
quick_checks() {
  [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci || return 1
  npm run -s test:changed -- tests/*.test.mjs && npm run -s build
}
# Your checks pass, so Claude can stop
if quick_checks > /tmp/check.log 2>&1 < /dev/null; then
  rm -f /tmp/check.tries; exit 0
fi
# Still failing after three tries, so let Claude stop
echo try >> /tmp/check.tries
if [ "$(wc -l < /tmp/check.tries)" -gt 3 ]; then
  rm -f /tmp/check.tries
  echo '{"systemMessage": "The quick checks are still failing after three tries"}'
  exit 0
fi
# Show Claude what failed, and send it back
echo "The quick checks failed:" >&2
tail -n 80 /tmp/check.log | tail -c 8000 >&2
echo "If a check is wrong or you can't reach something, don't work around it. Say what's blocking you." >&2
echo "Checks failed"
exit 2
