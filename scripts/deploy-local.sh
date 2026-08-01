#!/bin/zsh
set -eu

PLUGIN_ROOT="${0:A:h:h}"
ROOT="${TAKETRACE_ROOT:-${XDG_DATA_HOME:-$HOME/.local/share}/taketrace/editor}"
UPSTREAM="$PLUGIN_ROOT/upstream/OpenCut"
OVERLAY="$PLUGIN_ROOT/overlay"
COMPAT_PATCH="$PLUGIN_ROOT/patches/classic-compat.patch"
ENV_TEMPLATE="$PLUGIN_ROOT/config/env.local.example"

[[ -f "$UPSTREAM/package.json" ]] || { echo "missing bundled upstream editor source" >&2; exit 1; }
[[ -f "$COMPAT_PATCH" ]] || { echo "missing compatibility patch" >&2; exit 1; }

if [[ ! -e "$ROOT" ]]; then
	/bin/mkdir -p "${ROOT:h}"
	/bin/mkdir -p "$ROOT"
	/bin/cp -R "$UPSTREAM/." "$ROOT"
fi

[[ -f "$ROOT/package.json" && -d "$ROOT/apps/web" ]] || {
	echo "refusing to deploy over an unknown directory: $ROOT" >&2
	exit 1
}

/bin/cp -R "$OVERLAY/." "$ROOT"

compat_is_applied() {
	/usr/bin/grep -q '"next": "16.1.3"' "$ROOT/package.json" &&
		/usr/bin/grep -q 'export function isShortcutKey' "$ROOT/apps/web/src/actions/keybinding.ts" &&
		/usr/bin/grep -q 'export function isActionWithOptionalArgs' "$ROOT/apps/web/src/actions/definitions.ts" &&
		/usr/bin/grep -q 'videoData.fps > 0' "$ROOT/apps/web/src/media/processing.ts" &&
		/usr/bin/grep -q 'mimeType?: string' "$ROOT/apps/web/src/services/storage/types.ts" &&
		/usr/bin/grep -q 'new IndexedDBAdapter<ProjectRecord>({' "$ROOT/apps/web/src/services/storage/migrations/runner.ts" &&
		/usr/bin/grep -q 'stickersRegistry.register({' "$ROOT/apps/web/src/stickers/providers/index.ts"
}

if ! compat_is_applied; then
	(cd "$ROOT" && /usr/bin/patch -p1 < "$COMPAT_PATCH")
fi

if [[ ! -f "$ROOT/apps/web/.env.local" ]]; then
	/bin/cp "$ENV_TEMPLATE" "$ROOT/apps/web/.env.local"
fi

if [[ "${TAKETRACE_SKIP_INSTALL:-0}" != "1" ]]; then
	(cd "$ROOT" && npx --yes bun@1.2.18 install)
fi

if [[ "${TAKETRACE_SKIP_BUILD:-0}" != "1" ]]; then
	(cd "$ROOT" && /usr/bin/env NEXT_TELEMETRY_DISABLED=1 npx --yes bun@1.2.18 run build:web)
fi

echo "taketrace deployed: $ROOT"
