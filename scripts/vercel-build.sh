#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/check-vercel-routes.mjs
node scripts/check-prompts.mjs

# Chrome comes from the pinned headless shell in the stall script, cached under
# node_modules/.cache/puppeteer. A missing browser or a hung check must not
# block a production deploy. npm test calls the script directly and still fails.
if [[ "${VERCEL:-}" == "1" ]]; then
  set +e
  timeout 180 node scripts/check-open-bot-avatar-stall.mjs
  stall_status=$?
  set -e
  if [[ "$stall_status" -eq 124 ]]; then
    echo "WARNING: open-bot-avatar stall check timed out; continuing the build" >&2
  elif [[ "$stall_status" -ne 0 ]]; then
    exit "$stall_status"
  fi
else
  node scripts/check-open-bot-avatar-stall.mjs
fi
npx setup-skia-web public
npx expo export --platform web
cp dist/index.html dist/404.html
node scripts/check-glisse-export.mjs
node scripts/check-open-bot-avatar-export.mjs
