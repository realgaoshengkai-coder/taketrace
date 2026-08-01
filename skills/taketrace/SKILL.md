---
name: taketrace
description: Use when Codex should plan, inspect, edit, preview, transcribe, or export a local video through TakeTrace with reversible timeline commands and verified output.
---

# TakeTrace

Codex is the only Director. TakeTrace has one local editor, timeline, storage, preview, and export source of truth. Do not route the user's request through Mr.Director `/api/chat`, Gemini, OpenAI, Ollama, or another LLM.

## Source contract

- The unchanged original source is at `../../upstream/OpenCut` relative to this skill directory.
- Provenance is recorded in `../../UPSTREAM.json`.
- The original snapshot is OpenCut Classic `main` commit `cf5e79e919144200294fb9fed22a222592a0aeea`.
- Integration files are under `../../overlay`; small upstream compatibility repairs are explicit in `../../patches/classic-compat.patch`.
- The upstream snapshot stays byte-identical; deployment copies it before applying either integration layer.
- Read the upstream root `AGENTS.md` before changing a deployment copy.

## Control contract

Read `references/direct-control.md` before editing. Use the available Playwright skill and its CLI wrapper to work in a real browser. Always take a fresh snapshot before using element refs.

The verified runtime is `http://127.0.0.1:3000`. Deploy once with `../../scripts/deploy-local.sh`, then start or inspect it with `../../scripts/manage-local.sh`.

Bridge version 2 exposes two localhost-only globals inside an editor page:

- `window.__TAKETRACE__`: stable JSON-friendly operations.
- `window.__TAKETRACE_EDITOR__`: the original upstream `EditorCore` instance for advanced operations.

Prefer the stable bridge. Use the raw editor only after reading the relevant upstream manager/command and reusing its public method; never mutate IndexedDB, OPFS, scene tracks, or project objects behind the managers.

## Editing workflow

1. Start TakeTrace and open `/projects` with Playwright.
2. Create or select the intended project in the UI.
3. Import local files through the UI file chooser; browser file permission is a real security boundary and must not be bypassed.
4. Read `__TAKETRACE__.getState()` and inspect media metadata and current tracks.
5. For a complex edit, write an `edit-plan.json` with status `approved` and validate it with `../../scripts/receipt.mjs validate`; do not execute a draft plan.
6. Apply edits through the bridge or original `EditorCore` command methods. They must enter the editor's undo/redo history.
7. Call `save()`, reload the page, and read state again to prove persistence.
8. Preview in the real UI. Export through TakeTrace, then build and verify the run bundle with `../../scripts/receipt.mjs`; inspect an extracted frame before calling the deliverable complete.

For transcription, use TakeTrace's Captions panel and its local Whisper models. Prefer a small smoke sample before downloading a large model. Treat a server-side transcription backend as a future fallback only if measured accuracy or timestamp evidence shows a real gap.

## Safety

- Keep the runtime bound to `127.0.0.1`.
- Do not expose the raw bridge on a remote hostname.
- Do not restore React Scan, Databuddy, BotId, remote fonts, or another automatically executed third-party script to the local editor origin.
- Preserve a pre-edit `getState()` snapshot under the current task's `work/` directory before destructive timeline changes.
- Record each allowlisted operation and its result in `operations.json`; require a successful reload before setting `reloadVerified` to true.
- Report browser console, export, or validation failures verbatim.
- Do not claim an edit from a successful command alone; require persistence and output verification.
