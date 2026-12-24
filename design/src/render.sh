#!/bin/sh
# Render a mockup to PNG with headless Chrome (2x for crisp output).
# Usage: ./render.sh <page.html[?query]> <width> <height> <output-name>
#   e.g. ./render.sh resolve.html?state=final 1440 1240 09-resolved
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
  --virtual-time-budget=6000 --window-size="$2,$3" \
  --screenshot="$DIR/../$4.png" "file://$DIR/$1" 2>/dev/null
echo "wrote design/$4.png"
