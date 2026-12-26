#!/bin/sh
# Prints the record book for both fixtures to PDF with headless Chrome:
#   tests/.print-out/complete.pdf and tests/.print-out/incomplete.pdf
set -e
cd "$(dirname "$0")/../.."
npx vite build --config tests/print/vite.config.mjs --logLevel warn
OUT="$PWD/tests/.print-out"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
for c in complete incomplete; do
  "$CHROME" --headless --disable-gpu --no-pdf-header-footer --allow-file-access-from-files \
    --print-to-pdf="$OUT/$c.pdf" "file://$OUT/site/index.html?case=$c" 2>/dev/null
done
ls -l "$OUT"/*.pdf
