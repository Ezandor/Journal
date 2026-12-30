# Modular Journal

A journal that runs entirely in the browser. Pages are built from blocks, filled in, and decorated with stickers. There is no server and no account: everything is kept in the browser, and the whole journal exports to one `.json` file.

## Run it locally

The app uses ES modules, so it needs a web server instead of opening `index.html` directly:

```bash
python3 -m http.server
```

Then open <http://localhost:8000>.

## Deploy to Cloudflare

The site is published as a Cloudflare Worker that only serves files. `wrangler.jsonc` says what to publish, so connecting the repository needs just these build settings:

| Setting | Value |
|---|---|
| Production branch | `Main` |
| Build command | *(empty)* |
| Deploy command | `npx wrangler deploy` |
| Deploy command for other branches | `npx wrangler versions upload` |

Work happens on `Working`. Merging it into `Main` publishes it.

## Shortcuts

| Keys | Action |
|---|---|
| Ctrl+Z | Undo |
| Ctrl+Y or Ctrl+Shift+Z | Redo |
| Ctrl+S | Save to a file. Chrome and Edge ask for a file once and then keep saving to it; other browsers download a copy. |
| Ctrl+P | Print the open page |
| Esc | Deselect a sticker, cancel a drag, or close a window |

On a Mac, use ⌘ instead of Ctrl.

## Keeping your journal safe

The browser's storage is the only copy until you save or export, and clearing site data deletes it. Save to a file now and then.
