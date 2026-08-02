# TakeTrace

TakeTrace is a local-first agentic video studio for Codex. It packages a byte-identical MIT-licensed OpenCut Classic source snapshot, then applies an explicit TakeTrace overlay and audited compatibility patch at deployment time.

![TakeTrace editor with deterministic test media on the timeline](screenshots/editor.png)

The screenshot is captured from the deployed editor with generated color-bar
test media; it is not a mockup or a production claim.

The runtime architecture is deliberately single-brain:

```text
User -> Codex -> TakeTrace localhost bridge -> real EditorCore commands
                                              |-> IndexedDB + OPFS
                                              |-> local WebGPU Whisper
                                              |-> preview + WebCodecs export
```

There is no Qwen, Gemini, external OpenAI API key, or Mr.Director `/api/chat` hop. Codex is the only Agent. TakeTrace keeps one timeline and rendering source of truth.

Install it as a Codex Native plugin:

```bash
codex plugin marketplace add https://github.com/realgaoshengkai-coder/taketrace
codex plugin add taketrace@taketrace
```

Then ask Codex to edit a local video with TakeTrace, approve the proposed edit plan, and let the installed skill drive the real editor and verified export.

The local profile also removes React Scan, Databuddy, BotId, and Google-font loading from the runtime. No third-party JavaScript is automatically executed inside the editor origin, and Next telemetry is disabled by the service runner.

## Provenance

- Repository: [opencut-app/opencut-classic](https://github.com/opencut-app/opencut-classic)
- Branch: `main`
- Commit: `cf5e79e919144200294fb9fed22a222592a0aeea`
- Original files: `upstream/OpenCut/`
- Local overlay: `overlay/`
- Audited upstream compatibility fixes: `patches/classic-compat.patch`

See `UPSTREAM.json` for the tree, tracked-file count, and canonical git-archive SHA256.

## Overlay boundary

The integration delta is deliberately limited to integration, data-safety, and verified upstream compatibility surfaces:

- localhost bridge and its editor-page mount;
- reliable save barrier and storage-error propagation;
- project-boundary cleanup for undo, selection, and clipboard state;
- media metadata round-trip and first-insert undo correctness;
- fractional FPS preservation;
- stale OpenCut Classic call-site/export repairs required for a clean production build;
- local-only layout/Next configuration;
- focused SaveManager regression tests.

It does not replace the upstream timeline model, renderer, storage adapters, effects, masks, keyframes, or Whisper implementation.

## Deploy and run

Deploy the bundled original source and explicit integration delta:

```bash
scripts/deploy-local.sh
scripts/manage-local.sh start
scripts/verify-local.sh
```

The default runtime location is:

```text
~/.local/share/taketrace/editor
```

Open `http://127.0.0.1:3000/projects`. The bridge is exposed only when the page hostname is `127.0.0.1` or `localhost`.

Set `TAKETRACE_ROOT`, `TAKETRACE_NODE`, `TAKETRACE_TMUX`, or `TAKETRACE_CURL` to override locations. Deployment never deletes an existing directory and refuses to overwrite an unknown target. `start` runs a production build on loopback; `dev` is the explicit HMR mode. Neither is a public server.

## Edit plan and receipt

Complex edits use an approved `edit-plan.json`. The plugin does not add a second timeline or React execution engine: Codex applies only the plan's allowlisted operations through the existing localhost bridge, records the results, reloads the project, and exports through the real editor.

```bash
node scripts/receipt.mjs validate /path/to/edit-plan.json
node scripts/receipt.mjs build \
  --plan /path/to/edit-plan.json \
  --before /path/to/before-state.json \
  --after /path/to/after-state.json \
  --operations /path/to/operations.json \
  --export /path/to/export.mp4 \
  --input /path/to/source-media.mp4 \
  --out /path/to/run
node scripts/receipt.mjs verify /path/to/run/edit-receipt.json
```

Repeat `--input` in the same order as `plan.inputs`. Each source file is copied into the portable bundle and must match the approved SHA-256. The output contains the bound sources, JSON artifacts, verified export, FFprobe data, and a browser-readable `edit-receipt.html`. A changed step input, receipt field, HTML file, source, export or other artifact fails verification.

## Why there is no second Agent runtime

Once Codex is the Director, a second LLM loop, provider router, shell layer, local-file reasoner, and plan confirmer duplicate capabilities already present in Codex. A second timeline would also introduce a lossy mapper and dual-writer failure modes.

The editor foundation already ships local Whisper models through Transformers.js, including `whisper-large-v3-turbo`. A server-side transcription backend remains a possible future fallback only if measured ASR evidence shows a real gap.

## Attribution

TakeTrace is independent and is not an official OpenCut product. OpenCut contributors own the upstream editor work. Exact provenance and the preserved MIT license are recorded in `UPSTREAM.json`, `upstream/OpenCut/LICENSE`, and the marketplace root `THIRD_PARTY_NOTICES.md`.

For the 60-second, 3-minute, and deep-dive walkthrough, see [PORTFOLIO_NOTES.md](PORTFOLIO_NOTES.md).
