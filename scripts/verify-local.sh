#!/bin/zsh
set -eu

PLUGIN_ROOT="${0:A:h:h}"
OVERLAY="$PLUGIN_ROOT/overlay"
ROOT="${TAKETRACE_ROOT:-${XDG_DATA_HOME:-$HOME/.local/share}/taketrace/editor}"
MANAGER="$PLUGIN_ROOT/scripts/manage-local.sh"
URL="http://127.0.0.1:3000/projects"

zsh -n "$MANAGER" "$0"
[[ -d "$ROOT/apps/web" ]] || { echo "missing TakeTrace deployment: $ROOT" >&2; exit 1; }

integer overlay_count=0
while IFS= read -r overlay_file; do
	relative_file="${overlay_file#$OVERLAY/}"
	deployed_file="$ROOT/$relative_file"
	[[ -f "$deployed_file" ]] || {
		echo "missing deployed overlay file: $relative_file" >&2
		exit 1
	}
	/usr/bin/cmp -s "$overlay_file" "$deployed_file" || {
		echo "overlay drift: $relative_file" >&2
		exit 1
	}
	overlay_count+=1
done < <(/usr/bin/find "$OVERLAY" -type f -print | /usr/bin/sort)

(( overlay_count > 0 )) || { echo "overlay is empty" >&2; exit 1; }

if /usr/bin/grep -Eq 'react-scan|cdn\.databuddy|next/font/google|BotIdClient' "$ROOT/apps/web/src/app/layout.tsx"; then
	echo "remote executable or font loader remains in local layout" >&2
	exit 1
fi
if /usr/bin/grep -Eq 'withBotId|botid/next' "$ROOT/apps/web/next.config.ts"; then
	echo "BotId network wrapper remains in local Next config" >&2
	exit 1
fi
/usr/bin/grep -q 'version: 2' "$ROOT/apps/web/src/taketrace/bridge.tsx" || {
	echo "TakeTrace bridge version 2 is not deployed" >&2
	exit 1
}
/usr/bin/grep -q '"next": "16.1.3"' "$ROOT/package.json" || {
	echo "reproducible Next.js pin is not deployed" >&2
	exit 1
}
/usr/bin/grep -q 'mimeType?: string' "$ROOT/apps/web/src/services/storage/types.ts" || {
	echo "media MIME round-trip compatibility patch is not deployed" >&2
	exit 1
}
/usr/bin/grep -q 'export function isShortcutKey' "$ROOT/apps/web/src/actions/keybinding.ts" || {
	echo "upstream compatibility patch is not deployed" >&2
	exit 1
}
[[ -f "$ROOT/apps/web/.next/BUILD_ID" ]] || {
	echo "production build is missing" >&2
	exit 1
}

"$MANAGER" status
/usr/bin/grep -qx 'production' "$ROOT/.runtime/mode" || {
	echo "TakeTrace is not running in production mode" >&2
	exit 1
}
/usr/bin/curl -fsS --max-time 2 "$URL" >/dev/null

echo "taketrace verification passed ($overlay_count overlay files, $URL ready)"
