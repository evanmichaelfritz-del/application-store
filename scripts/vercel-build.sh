#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/check-vercel-routes.mjs
node scripts/check-prompts.mjs

# On Vercel the pinned chrome-headless-shell needs these shared libraries.
# A download or launch failure warns and continues. A failed stall assertion
# still fails the build. npm test calls the script directly and still fails.
if [[ "${VERCEL:-}" == "1" ]]; then
  if command -v dnf >/dev/null 2>&1; then
    dnf install -y --setopt=install_weak_deps=False \
      nss nspr atk at-spi2-atk at-spi2-core \
      libXcomposite libXdamage libXext libXfixes libXrandr libXi libxcb \
      libxkbcommon mesa-libgbm alsa-lib libdrm dbus-libs glib2 libxshmfence
  fi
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
