#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/check-vercel-routes.mjs
node scripts/check-prompts.mjs

# The build image is Amazon Linux and has no Chrome. The rpm pulls the
# libraries the stall check needs. A machine that already has Chrome skips this.
if [[ -z "${CHROME_PATH:-}" ]] \
  && [[ ! -x /usr/bin/google-chrome && ! -x /usr/bin/google-chrome-stable && ! -x /usr/bin/chromium && ! -x /usr/bin/chromium-browser ]]; then
  if ! command -v dnf >/dev/null 2>&1; then
    echo "open-bot-avatar stall: no Chrome and no dnf" >&2
    exit 1
  fi
  echo "open-bot-avatar stall: installing Google Chrome"
  rpm --import https://dl.google.com/linux/linux_signing_key.pub
  case "$(uname -m)" in
    aarch64|arm64) chrome_rpm=google-chrome-stable_current_aarch64.rpm ;;
    *) chrome_rpm=google-chrome-stable_current_x86_64.rpm ;;
  esac
  dnf install -y "https://dl.google.com/linux/direct/${chrome_rpm}"
fi
node scripts/check-open-bot-avatar-stall.mjs
npx setup-skia-web public
npx expo export --platform web
cp dist/index.html dist/404.html
node scripts/check-glisse-export.mjs
node scripts/check-open-bot-avatar-export.mjs
