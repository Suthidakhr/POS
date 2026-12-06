#!/usr/bin/env bash
#
# Release gate. Runs every mechanical check this repository has and exits
# non-zero if any of them fails.
#
#   ./check.sh          build, unit tests, and the static checks
#   ./check.sh --e2e    also the end-to-end suite (needs a database and Chrome)
#
# The point of this file is that it decides, and nothing else does. "Looks
# fine", "I verified it", and "that should work" are not results — the exit
# code is. If a check belongs in a release decision, it belongs in here where
# it runs the same way every time.
#
# The idea of putting the pass/fail decision in a deterministic script, outside
# the judgement of whatever assistant or person is doing the work, is taken from
# Panit Watcharawitch's Software Factory, which does this properly with its
# Quality Gate: https://github.com/panitw/software-factory
# This is a much smaller version of that idea, applied to one repository.

set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1

RUN_E2E=0
[ "${1:-}" = "--e2e" ] && RUN_E2E=1

pass=0
fail=0

ok()   { printf '  \033[32mPASS\033[0m  %s\n' "$1"; pass=$((pass+1)); }
bad()  { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; fail=$((fail+1)); [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/        /'; }
note() { printf '  ----  %s\n' "$1"; }

echo "── build ──────────────────────────────────────────────────────────────"
if out=$(npm run build 2>&1); then
  ok "tsc -b && vite build"
else
  bad "tsc -b && vite build" "$(printf '%s' "$out" | tail -15)"
fi

echo ""
echo "── unit tests ─────────────────────────────────────────────────────────"
if out=$(npm test 2>&1); then
  ok "$(printf '%s' "$out" | grep -oE '^# pass [0-9]+' | head -1) pricing assertions"
else
  bad "npm test" "$(printf '%s' "$out" | grep -E '^not ok|^# fail|AssertionError' | head -15)"
fi

echo ""
echo "── static checks ──────────────────────────────────────────────────────"

# Colour belongs in src/theme.ts. A hex literal anywhere else means the next
# rebrand is a hunt rather than an edit.
stray_hex=$(grep -rnE '#[0-9A-Fa-f]{3,6}' src --exclude=theme.ts --exclude=index.css 2>/dev/null || true)
if [ -z "$stray_hex" ]; then
  ok "no hex literals outside src/theme.ts"
else
  bad "hex literals found outside src/theme.ts" "$(printf '%s' "$stray_hex" | head -10)"
fi

# Every environment variable the server reads must appear in the template a
# buyer copies. The release that shipped without JWT_SECRET documented left a
# server that exited on startup for anyone following the setup instructions.
missing_env=$(node -e '
const fs = require("fs")
const read = p => { try { return fs.readFileSync(p, "utf8") } catch { return "" } }
const src = ["server/server.js","server/db.js","server/lib/constants.js","server/lib/events.js",
             "server/routes/auth.js","server/routes/orders.js","server/routes/summary.js",
             "server/routes/staff.js","server/routes/menu.js","server/routes/members.js",
             "server/middleware/auth.js"].map(read).join("\n")
const used = new Set([...src.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map(m => m[1]))
const documented = read("server/.env.example")
const missing = [...used].filter(v => !documented.includes(v)).sort()
if (missing.length) console.log(missing.join(", "))
' 2>/dev/null || true)
if [ -z "$missing_env" ]; then
  ok "server/.env.example documents every variable the server reads"
else
  bad "server/.env.example is missing variables the server reads" "$missing_env"
fi

# The two manifests are deliberately duplicated so one root install serves the
# whole deploy. Duplicated on purpose still means they have to agree.
ver_mismatch=$(node -e '
const a = require("./package.json").version
const b = require("./server/package.json").version
if (a !== b) console.log(`root ${a} vs server ${b}`)
' 2>/dev/null || true)
if [ -z "$ver_mismatch" ]; then
  ok "package.json versions agree ($(node -e 'console.log(require("./package.json").version)'))"
else
  bad "package.json versions disagree" "$ver_mismatch"
fi

dep_mismatch=$(node -e '
const root = require("./package.json").dependencies || {}
const srv = require("./server/package.json").dependencies || {}
const bad = Object.keys(srv).filter(k => root[k] !== srv[k])
  .map(k => `${k}: root ${root[k] ?? "(absent)"} vs server ${srv[k]}`)
if (bad.length) console.log(bad.join("\n"))
' 2>/dev/null || true)
if [ -z "$dep_mismatch" ]; then
  ok "server dependencies match the root manifest"
else
  bad "server dependencies drift from the root manifest" "$dep_mismatch"
fi

# A broken link in the documentation is a reader sent nowhere.
broken_links=$(node -e '
const fs = require("fs"), path = require("path")
const walk = d => fs.readdirSync(d, {withFileTypes:true})
  .flatMap(e => e.isDirectory() ? walk(path.join(d, e.name))
                                : (e.name.endsWith(".md") ? [path.join(d, e.name)] : []))
const files = ["README.md","CHANGELOG.md", ...walk("docs")]
const broken = []
for (const f of files)
  for (const m of fs.readFileSync(f,"utf8").matchAll(/\]\((\.[^)#]*?)(#[^)]*)?\)/g))
    if (!fs.existsSync(path.join(path.dirname(f), m[1]))) broken.push(`${f} -> ${m[1]}`)
if (broken.length) console.log(broken.join("\n"))
' 2>/dev/null || true)
if [ -z "$broken_links" ]; then
  ok "every relative link in the documentation resolves"
else
  bad "broken documentation links" "$broken_links"
fi

# Signing a commit is the one thing the owner has asked never to happen.
trailers=$(git log origin/main..HEAD --format='%B' 2>/dev/null \
  | grep -icE 'co-authored-by|generated with \[' || true)
if [ "${trailers:-0}" -eq 0 ]; then
  ok "no attribution trailers in unpushed commits"
else
  bad "attribution trailer found in an unpushed commit" "$trailers occurrence(s)"
fi

if [ "$RUN_E2E" -eq 1 ]; then
  echo ""
  echo "── end to end ─────────────────────────────────────────────────────────"
  if out=$(npm run test:e2e 2>&1); then
    ok "receipt printing, in a real browser"
  else
    bad "npm run test:e2e" "$(printf '%s' "$out" | tail -20)"
  fi
else
  echo ""
  note "end-to-end suite skipped — run ./check.sh --e2e (needs a database and Chrome)"
fi

echo ""
echo "──────────────────────────────────────────────────────────────────────"
if [ "$fail" -eq 0 ]; then
  printf '  \033[32m%s passed, 0 failed\033[0m\n' "$pass"
  [ "$RUN_E2E" -eq 0 ] && echo "  (end-to-end not run — do that before a release)"
  exit 0
else
  printf '  \033[31m%s passed, %s FAILED\033[0m — not releasable\n' "$pass" "$fail"
  exit 1
fi
