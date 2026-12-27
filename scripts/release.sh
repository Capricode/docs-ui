#!/usr/bin/env bash
# Builds cdoc and copies dist/ into the Capricode Docs repository, where the
# service serves it at /ui/<version>/. The version comes from package.json.
#
#   scripts/release.sh [path/to/lm-files] [--force]
#
# The lm-files path defaults to $LM_FILES, then ~/repos/lm-files. A version
# that is already there is never overwritten (pages link exact versions and
# browsers cache them for good) unless --force is given, e.g. for a version
# that hasn't been deployed yet.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
target_repo="${LM_FILES:-$HOME/repos/lm-files}"
force=0
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) target_repo="$arg" ;;
  esac
done

version="$(node -p "require('$root/package.json').version")"
dest="$target_repo/server/ui/$version"

if [ ! -d "$target_repo/server" ]; then
  echo "release: $target_repo doesn't look like the lm-files repository (no server/)" >&2
  exit 1
fi
if [ -e "$dest" ] && [ "$force" != 1 ]; then
  echo "release: $dest exists already; bump the version in package.json (or pass --force for an undeployed version)" >&2
  exit 1
fi

cd "$root"
npm run build

rm -rf "$dest"
mkdir -p "$dest"
cp -R dist/. "$dest/"
echo "cdoc $version -> $dest"
find "$dest" -type f | sed "s|^$dest/|  |" | sort
