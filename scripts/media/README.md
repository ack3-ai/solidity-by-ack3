# Media sources

Everything under `images/` and `resources/walkthrough/` that shows the extension is generated from
here, so it can be re-made when the UI changes. Nothing in this folder ships in the VSIX
(`.vscodeignore`).

| Asset | Made by |
|---|---|
| `images/icon.png` | `icon/icon.py` (Blender, Cycles), then `icon/tile.py` |
| `images/readme/solidity_by_ack3.gif` | `capture/scenes.js` hero scenes, `capture/compose.js hero` |
| `images/readme/diagnostics/2-realtime-detectors.gif`, `3-sidebar-overview.gif`, `images/readme/development/go_to_definition.gif`, `references.gif`, `graph.gif` | the same recordings, `compose.js detectors sidebar definition references graph` |
| `resources/walkthrough/demo.gif` | `scenes.js walkTest`, `compose.js walkTest` |
| `resources/walkthrough/detectors.png`, `lsp.png`, `graphs.png`, `wake-banner.png` | `capture/cards.js` |

The other README clips (`1-compilation-errors`, `document_links`, `hover`, `outline`, `codelens`)
are older hand recordings and have no scene here yet.

## What is real

The captures are a real VS Code window running the packaged extension against Wake on the small
project in `demo/vault-protocol`. Its findings are real `wake detect` output (the reentrancy in
`Vault.withdrawEth` is there on purpose), and `wake test` really runs. Captions, the push-ins and
the macOS window buttons are added in composition; nothing inside the window is drawn.

## Capture

Needs VS Code, Node, `ffmpeg`, and a Python venv with `eth-wake`.

1. Package the extension (`npx vsce package`) and install it into an isolated profile:
   `code --user-data-dir /tmp/s4v-vsc/udd --extensions-dir /tmp/s4v-vsc/ext --install-extension solidity-by-ack3-*.vsix`
2. Copy `demo/vault-protocol` to `~/vault-protocol` (a path without a user or company name in it
   beyond the home folder; the references peek prints it), `git init` it and commit everything
   except `tests/test_vault_fuzz.py`, so the tree shows one untracked file and blame has dates.
3. `cd capture && npm install`, put `space-grotesk-{500,700}.woff2` and `space-mono-{400,700}.woff2`
   (both OFL) in `scripts/media/fonts/`.
4. `S4V_WAKE=/path/to/venv/bin/wake node scenes.js heroDetect heroTriage heroNavigate heroGraph walkTest`
   writes frames to `scripts/media/clips/`. `S4V_VSC` and `S4V_PROJECT` override the profile and
   project paths.
5. `node compose.js hero detectors sidebar definition references graph walkTest` and
   `node cards.js` write to `scripts/media/out/`. Copy the results over the assets above.

The window is 1080 x 660 points at UI zoom 1 with the stock Dark Modern theme and default layout.
The terminal scene uses `zsh -f` with a prompt that prints only the folder, so no user or host
name is recorded.

## Icon

Needs a Python 3.13 venv with `bpy` (5.2) and `pillow`; no Blender app.

```
python icon/icon.py render.png size=1024 spp=384
python icon/tile.py render.png ../../images/icon.png 256
```

`icon.py` builds the Ethereum octahedron so that the straight-on view is the flat logo, lights each
visible facet with its own panel, and inlays the Wake mark (`icon/wake-paths.txt`, the mark's own
paths) across the two belt facets. `chevron=cyan` renders the alternative with a cyan lower piece.
