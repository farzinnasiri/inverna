#!/bin/bash
# Renders og.html into site/public/og.jpg (1200x630), the link-preview picture.
# Needs Google Chrome (or CHROME=/path/to/chrome) and macOS's sips.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Draw at 2x, then scale down, so type and the ribbon stay crisp.
"$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
  --window-size=1200,630 --virtual-time-budget=4000 --allow-file-access-from-files \
  --screenshot="$tmp/og.png" "file://$here/og.html" >/dev/null 2>&1

sips --resampleWidth 1200 "$tmp/og.png" >/dev/null
sips -s format jpeg -s formatOptions 86 "$tmp/og.png" --out "$here/../public/og.jpg" >/dev/null
echo "site/public/og.jpg: $(sips -g pixelWidth -g pixelHeight "$here/../public/og.jpg" | awk '/pixel/{printf "%s ", $2}')· $(( $(wc -c < "$here/../public/og.jpg") / 1024 )) KB"
