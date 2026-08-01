#!/bin/zsh
set -eu

ROOT="${TAKETRACE_ROOT:-${XDG_DATA_HOME:-$HOME/.local/share}/taketrace/editor}"
SESSION="taketrace"
LOG_FILE="$ROOT/.runtime/web.log"
MODE_FILE="$ROOT/.runtime/mode"
NODE="${TAKETRACE_NODE:-$(command -v node 2>/dev/null || true)}"
NEXT="$ROOT/node_modules/next/dist/bin/next"
TMUX="${TAKETRACE_TMUX:-/opt/homebrew/bin/tmux}"
CURL="${TAKETRACE_CURL:-/usr/bin/curl}"
URL="http://127.0.0.1:3000/projects"

is_running() {
	[[ -x "$TMUX" ]] && "$TMUX" has-session -t "$SESSION" 2>/dev/null
}

is_ready() {
	[[ -x "$CURL" ]] && "$CURL" -fsS --max-time 2 "$URL" >/dev/null 2>&1
}

show_status() {
	if is_running && is_ready; then
		local pid
		local mode
		pid=$("$TMUX" list-panes -t "$SESSION" -F '#{pane_pid}' | head -1)
		if [[ -f "$MODE_FILE" ]]; then mode=$(<"$MODE_FILE"); else mode=unknown; fi
		echo "taketrace: ready ($mode, tmux $SESSION, pid ${pid:-n/a}, $URL)"
	elif is_running; then
		echo "taketrace: unhealthy (tmux $SESSION is alive, $URL is not ready)" >&2
		return 1
	else
		echo "taketrace: stopped"
		return 1
	fi
}

start_service() {
	local mode="${1:-production}"
	[[ -x "$TMUX" ]] || { echo "tmux is required; set TAKETRACE_TMUX" >&2; exit 1; }
	[[ -n "$NODE" && -x "$NODE" ]] || { echo "node is required; set TAKETRACE_NODE" >&2; exit 1; }
	[[ -x "$CURL" ]] || { echo "curl is required; set TAKETRACE_CURL" >&2; exit 1; }
	[[ -f "$NEXT" ]] || {
		echo "missing dependencies: run deploy-local.sh" >&2
		exit 1
	}
	[[ -f "$ROOT/apps/web/.env.local" ]] || {
		echo "missing local configuration: $ROOT/apps/web/.env.local" >&2
		exit 1
	}
	if [[ "$mode" == "production" && ! -f "$ROOT/apps/web/.next/BUILD_ID" ]]; then
		echo "missing production build: run deploy-local.sh" >&2
		exit 1
	fi
	mkdir -p "$ROOT/.runtime"
	if ! is_running; then
		local command
		if [[ "$mode" == "development" ]]; then
			command="exec /usr/bin/env NEXT_TELEMETRY_DISABLED=1 '$NODE' '$NEXT' dev --turbopack --hostname 127.0.0.1 >>'$LOG_FILE' 2>&1"
		else
			command="exec /usr/bin/env NEXT_TELEMETRY_DISABLED=1 '$NODE' '$NEXT' start --hostname 127.0.0.1 --port 3000 >>'$LOG_FILE' 2>&1"
		fi
		print -r -- "$mode" > "$MODE_FILE"
		"$TMUX" new-session -d -s "$SESSION" -c "$ROOT/apps/web" "$command"
	fi

	local attempt
	for attempt in {1..40}; do
		if is_running && is_ready; then
			show_status
			return 0
		fi
		sleep 0.25
	done

	echo "taketrace failed to become ready at $URL" >&2
	tail -n 40 "$LOG_FILE" >&2 2>/dev/null || true
	return 1
}

stop_service() {
	if is_running; then
		"$TMUX" kill-session -t "$SESSION"
	fi
	[[ ! -e "$MODE_FILE" ]] || /bin/rm "$MODE_FILE"
	echo "taketrace: stopped"
}

case "${1:-status}" in
	start) start_service production ;;
	dev) start_service development ;;
	stop) stop_service ;;
	restart) stop_service; start_service production ;;
	status) show_status ;;
	*) echo "usage: $0 {start|dev|stop|restart|status}" >&2; exit 2 ;;
esac
