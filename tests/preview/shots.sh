#!/bin/sh
# Screenshots of the app with made-up data, at phone, tablet and desktop widths:
#   tests/.preview-shots/<screen>-<width>-<state>.png
# Optional: SCREENS="dash goals" WIDTHS="390 1360" STATE=refresh-error tests/preview/shots.sh
# QUERY="level=bm" adds to the address (see fakeStore.tsx) and to the file name.
# Desktop Chrome won't open a window narrower than ~500px, so phone widths are drawn
# inside an iframe of exactly that width (frame.html), which is what media queries see.
set -e
cd "$(dirname "$0")/../.."
npx vite build --config tests/preview/vite.config.mjs --logLevel warn
OUT="$PWD/tests/.preview-out"
SHOTS="$PWD/tests/.preview-shots"; mkdir -p "$SHOTS"
cat > "$OUT/frame.html" <<'HTML'
<!DOCTYPE html><html><body style="margin:0;background:#222">
<script>
const q = new URLSearchParams(location.search);
const f = document.createElement('iframe');
f.src = 'index.html?state=' + q.get('state') + (q.get('query') ? '&' + q.get('query') : '') + (q.get('hash') || '');
f.width = q.get('w'); f.height = q.get('h'); f.style.border = '0'; f.style.display = 'block';
document.body.appendChild(f);
</script></body></html>
HTML
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
STATE="${STATE:-ok}"
Q="${QUERY:+&$QUERY}"
TAG="$STATE${QUERY:+-$(printf %s "$QUERY" | tr "=&" "-_")}"
for s in ${SCREENS:-dash log goals exp friends friend book resources settings}; do
  case "$s" in dash) hash="" ;; friend) hash="#/friend/f1" ;; *) hash="#/$s" ;; esac
  for w in ${WIDTHS:-390 800 1360}; do
    h=900
    if [ "$w" -lt 500 ]; then
      h=844
      enc=$(printf '%s' "$hash" | sed 's|#|%23|g; s|/|%2F|g')
      url="file://$OUT/frame.html?state=$STATE&w=$w&h=$h&hash=$enc&query=$(printf %s "$QUERY" | sed 's|&|%26|g; s|=|%3D|g')"
      win="520,$h"
    else
      url="file://$OUT/index.html?state=$STATE$Q$hash"
      win="$w,$h"
    fi
    # Reduced motion: headless Chrome's clock doesn't wait for CSS animations, so without it a
    # screenshot can catch a panel half faded in. Its own profile keeps an open Chrome out of the way.
    "$CHROME" --headless --user-data-dir="$OUT/chrome-profile" --disable-gpu --hide-scrollbars --allow-file-access-from-files \
      --force-prefers-reduced-motion --virtual-time-budget=4000 \
      --window-size="$win" --screenshot="$SHOTS/$s-$w-$TAG.png" "$url" 2>/dev/null
  done
done
ls "$SHOTS"
