# Award Ledger

## Preview with made-up data

The preview (`tests/preview/`) is the real app with the store swapped for made-up participants. It never touches Supabase. To look at it in a browser, always serve it from a local web server:

```bash
npx vite build --config tests/preview/vite.config.mjs
python3 -m http.server 4173 --bind 127.0.0.1 --directory tests/.preview-out
```

Then open <http://localhost:4173/?who=incomplete#/>. Query options (`who=incomplete`, `who=new`, `state=signed-out`, `state=recovering`, `approval=entries`, `level=gm`, `entries=logged`, `activities=none`, `trip=ended`, `fail=save`, `fail=answer`, `click=<selector>`) go before the `#`; the screen (`#/log`, `#/goals`, `#/exp`, `#/friends`, `#/approve/demo`) goes after it. The README's Tests section lists them all.

Never give a `file://` link or tell anyone to open `tests/.preview-out/index.html` directly: Chrome blocks the page's scripts there, so it shows a white page.

`tests/preview/shots.sh` takes the screenshots by itself (headless Chrome, which is allowed to read local files) and needs no server.
