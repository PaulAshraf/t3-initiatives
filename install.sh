#!/usr/bin/env bash
# Builds T3 Initiatives as a custom frontend against your installed T3 Code version.
#
# Usage:
#   ./install.sh                   # auto-detect installed T3 Code version
#   ./install.sh 0.1.18            # build against an explicit tag (v0.1.18)
#   T3_INITIATIVES_BUILD_DIR=~/path ./install.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UPSTREAM_REPO="${T3_INITIATIVES_UPSTREAM_REPO:-${T3_PROJECTS_UPSTREAM_REPO:-https://github.com/pingdotgg/t3code.git}}"
BUILD_DIR="${T3_INITIATIVES_BUILD_DIR:-${T3_PROJECTS_BUILD_DIR:-$HOME/.t3-initiatives/t3code}}"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nerror: %s\n' "$*" >&2; exit 1; }

detect_version_mac() {
  local root name app first=""
  for name in "T3 Code (Beta)" "T3 Code" "T3 Code (Nightly)"; do
    for root in /Applications "$HOME/Applications"; do
      app="$root/$name.app"
      [ -d "$app" ] || continue
      if pgrep -qf "^$(printf %s "$app" | sed 's/[().]/\\&/g')/Contents/MacOS/"; then
        first="$app"
        break 2
      fi
      [ -n "$first" ] || first="$app"
    done
  done
  [ -z "$first" ] || defaults read "$first/Contents/Info" CFBundleShortVersionString 2>/dev/null || true
}

VERSION="${1:-}"
if [ -z "$VERSION" ] && [ "$(uname -s)" = "Darwin" ]; then
  VERSION="$(detect_version_mac)"
fi
VERSION="${VERSION#v}"
if [ -z "$VERSION" ]; then
  die "Could not detect your T3 Code version. Pass it explicitly, e.g.: ./install.sh 0.1.18"
fi

TAG="v$VERSION"
command -v git >/dev/null 2>&1 || die "git is required."
command -v node >/dev/null 2>&1 || die "node is required."
command -v vp >/dev/null 2>&1 || die "Vite+ (vp) is required. Install from https://vite.plus"

# Ensure Vite+'s managed pnpm takes precedence over older global pnpm installs (e.g. Homebrew pnpm 8).
if [ -d "$HOME/.local/share/vite-plus/fallback-bin" ]; then
  export PATH="$HOME/.local/share/vite-plus/fallback-bin:$PATH"
fi

say "Preparing upstream T3 Code $TAG in $BUILD_DIR"
if [ -d "$BUILD_DIR/.git" ]; then
  git -C "$BUILD_DIR" reset --hard --quiet
  git -C "$BUILD_DIR" clean -fd --quiet -e node_modules -e 'apps/*/node_modules' -e 'packages/*/node_modules'
  git -C "$BUILD_DIR" fetch --quiet --depth 1 origin "refs/tags/$TAG"
  git -C "$BUILD_DIR" checkout --quiet --detach FETCH_HEAD
else
  mkdir -p "$(dirname "$BUILD_DIR")"
  git clone --depth 1 --branch "$TAG" "$UPSTREAM_REPO" "$BUILD_DIR"
fi

say "Applying T3 Initiatives overlay"
node "$SCRIPT_DIR/scripts/apply.mjs" "$BUILD_DIR"

say "Installing web build dependencies (vp i --filter . --filter @t3tools/web...)"
(cd "$BUILD_DIR" && vp i --filter . --filter @t3tools/web...)

say "Building apps/web/dist"
(cd "$BUILD_DIR/apps/web" && MIMALLOC_ALLOW_THP=0 vp build)

DIST_DIR="$BUILD_DIR/apps/web/dist"
[ -f "$DIST_DIR/index.html" ] || die "Build succeeded but $DIST_DIR/index.html is missing."

if command -v pbcopy >/dev/null 2>&1; then
  printf '%s' "$DIST_DIR" | pbcopy
  COPIED=" (copied to clipboard)"
else
  COPIED=""
fi

say "Done!"
printf 'Custom frontend bundle:\n  %s%s\n\n' "$DIST_DIR" "$COPIED"
printf 'In T3 Code Desktop:\n'
printf '  1. Open View -> Use Custom Frontend...\n'
printf '  2. Press Cmd+Shift+G, paste the path above, and select the folder\n'
printf '  3. Click "Trust and Use"\n\n'
printf 'To revert anytime: View -> Restore Bundled Frontend\n'
