#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

EXT_DIR="$PWD/build"
USER_DATA_DIR="${CHROMIUM_USER_DATA_DIR:-$PWD/.chromiumCache}"
PREFS_FILE="$USER_DATA_DIR/Default/Preferences"
TARGET_URL="${1:-https://web-sqlite-js.wuchuheng.com/#practice}"

if [[ ! -f "$EXT_DIR/manifest.json" || ! -f "$EXT_DIR/panel.html" ]] ||
  [[ -n "$(find src public scripts package.json package-lock.json vite.config.ts LICENSE ./*.html -newer "$EXT_DIR/manifest.json" -print -quit)" ]]; then
  npm run build
fi

mkdir -p "$USER_DATA_DIR/Default"
if [[ ! -f "$PREFS_FILE" ]]; then
  printf '%s\n' '{"extensions":{"ui":{"developer_mode":true}}}' > "$PREFS_FILE"
fi

printf 'Loading Web SQLite DevTools %s from %s\n' "$(node -p 'require("./build/manifest.json").version_name')" "$EXT_DIR"
if [[ -L "$USER_DATA_DIR/SingletonLock" ]]; then
  echo "Chromium may reuse a running profile. Reload the extension in chrome://extensions and reopen DevTools. If needed, reload the inspected page."
fi
exec "${CHROMIUM_BIN:-chromium}" \
  --remote-debugging-port="${CHROMIUM_DEBUG_PORT:-9222}" \
  --user-data-dir="$USER_DATA_DIR" \
  --disable-extensions-except="$EXT_DIR" \
  --load-extension="$EXT_DIR" \
  --no-first-run \
  --auto-open-devtools-for-tabs \
  "$TARGET_URL"
