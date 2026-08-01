# Direct Control Reference

Set the Playwright wrapper as required by the Playwright skill:

```bash
export CODEX_HOME="${CODEX_HOME:-$HOME/.codex}"
export PWCLI="$CODEX_HOME/skills/playwright/scripts/playwright_cli.sh"
```

Use a dedicated browser session:

```bash
"$PWCLI" -s=taketrace open http://127.0.0.1:3000/projects --headed
"$PWCLI" -s=taketrace snapshot
```

## Read canonical state

On an editor page, after a fresh snapshot:

```bash
"$PWCLI" -s=taketrace eval '() => window.__TAKETRACE__?.getState()'
```

Bridge version 2 returns project metadata, bounded local media metadata, the active scene's overlay/main/audio tracks, element time in both internal ticks and seconds, and undo/redo availability. File blobs, object URLs, and thumbnail data URLs are intentionally omitted.

## Stable bridge operations

Add an already imported media asset:

```javascript
async () => {
  const api = window.__TAKETRACE__;
  const state = api.getState();
  return api.addMediaToTimeline({mediaId: state.media[0].id, startSeconds: 0});
}
```

`startSeconds` and split `atSeconds` must be finite and non-negative. The bridge rejects invalid values before they can enter OpenCut's command history.

Split an element:

```javascript
async () => {
  const api = window.__TAKETRACE__;
  const state = api.getState();
  const track = state.scene.tracks.main;
  return api.split({
    elements: [{trackId: track.id, elementId: track.elements[0].id}],
    atSeconds: 3.5
  });
}
```

Remove, undo, redo, and save:

```javascript
await api.remove({elements: [{trackId, elementId}]});
await api.undo();
await api.redo();
await api.save();
```

## Advanced operations

`window.__TAKETRACE_EDITOR__` is the actual upstream `EditorCore`. Read the matching file under `apps/web/src/core/managers/` or `apps/web/src/commands/` before invoking it. Prefer methods such as `editor.timeline.updateElements`, `moveElements`, `addClipEffect`, `upsertKeyframes`, and project export. These methods preserve validation and history; direct object or storage mutation does not.

## Media import and export

Use Playwright `click` followed by `upload /absolute/path` for the Import file chooser. Export through the visible Export dialog so the original renderer and browser download path are exercised. Playwright reports the downloaded path; verify it with:

```bash
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate -of json /path/to/export.mp4
ffmpeg -hide_banner -loglevel error -y -i /path/to/export.mp4 -frames:v 1 /path/to/frame.png
```

## Run receipt

After reload verification and export, create the portable run bundle:

```bash
node ../../scripts/receipt.mjs build \
  --plan /path/to/edit-plan.json \
  --before /path/to/before-state.json \
  --after /path/to/after-state.json \
  --operations /path/to/operations.json \
  --export /path/to/export.mp4 \
  --input /path/to/source-media.mp4 \
  --out "${XDG_DATA_HOME:-$HOME/.local/share}/taketrace/runs/<run-id>"
node ../../scripts/receipt.mjs verify \
  "${XDG_DATA_HOME:-$HOME/.local/share}/taketrace/runs/<run-id>/edit-receipt.json"
```

Repeat `--input` in the same order as `plan.inputs`; every source must match its approved SHA-256. The plan schema permits only `addMediaToTimeline`, `split`, `remove`, `undo`, `redo`, and `save`. Keep advanced raw-editor actions outside the receipt contract until they have a stable bridge operation.
