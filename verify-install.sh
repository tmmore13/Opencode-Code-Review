#!/usr/bin/env bash
set -u

CONFIG_DIR="${OPENCODE_CONFIG_DIR:-$HOME/.config/opencode}"
PLUGIN_DIR="${OPENCODE_CODE_REVIEW_PLUGIN_DIR:-$CONFIG_DIR/plugins/code-review}"
CONFIG_PATH="$CONFIG_DIR/opencode.json"
FAILURES=0

pass() { printf 'ok   %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1"; FAILURES=$((FAILURES + 1)); }
warn() { printf 'warn %s\n' "$1"; }

check_file() {
  if [ -f "$1" ]; then pass "$2"; else fail "$2 (missing: $1)"; fi
}

echo "Code Review installation check"
echo "  config: ${CONFIG_DIR}"
echo "  plugin: ${PLUGIN_DIR}"
echo

check_file "$PLUGIN_DIR/package.json" "package.json exists"
check_file "$PLUGIN_DIR/dist/index.js" "server bundle exists"
check_file "$PLUGIN_DIR/dist/gui-experimental.cjs" "GUI bundle exists"

if [ -f "$PLUGIN_DIR/package.json" ]; then
  if node -e '
    const pkg = require(process.argv[1]);
    if (!pkg.exports || !pkg.exports["."] || !pkg.exports["./gui-experimental"]) process.exit(1);
  ' "$PLUGIN_DIR/package.json"; then
    pass "package.json exports server and GUI entry points"
  else
    fail "package.json is missing required exports"
  fi
fi

if [ -f "$PLUGIN_DIR/dist/gui-experimental.cjs" ]; then
  if node --check "$PLUGIN_DIR/dist/gui-experimental.cjs" 2>/dev/null; then
    pass "GUI bundle is valid JavaScript"
  else
    fail "GUI bundle has a syntax error"
  fi
fi

if [ -f "$PLUGIN_DIR/dist/index.js" ]; then
  if (cd "$PLUGIN_DIR" && node --input-type=module -e '
    const mod = await import(process.argv[1]);
    if (!mod.default || mod.default.id !== "code-review" || typeof mod.default.setup !== "function") process.exit(1);
  ' "$PLUGIN_DIR/dist/index.js"); then
    pass "server bundle loads and declares plugin id code-review"
  else
    fail "server bundle cannot be imported"
  fi
fi

if [ -f "$CONFIG_PATH" ]; then
  if node -e '
    const fs = require("fs");
    const path = require("path");
    const config = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const wanted = path.resolve(process.argv[2]);
    const plugins = Array.isArray(config.plugins) ? config.plugins : [];
    const found = plugins.some(entry => {
      const value = typeof entry === "string" ? entry : entry && (entry.path || entry.package);
      return typeof value === "string" && path.resolve(path.dirname(process.argv[1]), value) === wanted;
    });
    if (!found) process.exit(1);
  ' "$CONFIG_PATH" "$PLUGIN_DIR"; then
    pass "plugin directory is registered in opencode.json"
  else
    fail "plugin directory is not registered in opencode.json"
  fi
else
  fail "opencode.json not found at $CONFIG_PATH"
fi

LOG_FILE="${OPENCODE_LOG_FILE:-$HOME/.local/share/opencode/log/opencode.log}"
if [ -f "$LOG_FILE" ]; then
  if grep -Eiq 'code-review.*(error|failed to load|cannot find|exception)' "$LOG_FILE"; then
    warn "recent OpenCode log lines mention a code-review error; inspect $LOG_FILE"
  else
    pass "no code-review load errors found in the current log"
  fi
else
  warn "OpenCode log not found at $LOG_FILE"
fi

echo
if [ "$FAILURES" -eq 0 ]; then
  echo "All checks passed."
  exit 0
fi
echo "$FAILURES check(s) failed."
exit 1
