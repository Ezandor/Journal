# Modular Journal

A journal that runs entirely in the browser. Pages are built from blocks, filled in, and decorated with stickers. There is no server and no account: everything is kept in the browser, and the whole journal exports to one `.json` file.

## Run it locally

The app uses ES modules, so it needs a web server instead of opening `index.html` directly:

```bash
python3 -m http.server
```

Then open <http://localhost:8000>.

## Writing and editing

The journal opens in Write Mode, which shows only the page. The button in the top left corner opens a side panel with the contents and the stickers. **Edit** in that panel brings back the full interface, for layout, themes, your own sticker images, and files.

On pages with tick boxes, a palette of pen colours floats beside the page. Tap a colour, then a box. The same colour takes a tick away again, and another colour replaces it. The + adds colours of your own.

## Install it as an app

Choose Install in the side panel. In Chrome and Edge this installs the journal; in browsers that don't allow that, it shows the steps. On an iPad or iPhone these are Share, then Add to Home Screen. The journal then opens in its own window and works without a connection.

On an iPad or iPhone the installed app keeps its own storage, apart from Safari's. To move a journal over, export it in Safari and import that file in the app.

## Deploy to Cloudflare

The site is published as a Cloudflare Worker that only serves files. `wrangler.jsonc` says what to publish, so connecting the repository needs just these build settings:

| Setting | Value |
|---|---|
| Production branch | `Main` |
| Build command | *(empty)* |
| Deploy command | `npx wrangler deploy` |
| Deploy command for other branches | `npx wrangler preview` |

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
