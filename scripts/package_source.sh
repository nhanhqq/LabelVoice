#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Commit the source changes before packaging so the archive matches a commit." >&2
  exit 2
fi
if [[ -n "$(git status --porcelain --untracked-files=all | awk '$2 != "dist/" {print}')" ]]; then
  echo "Commit or remove untracked source files before packaging." >&2
  exit 2
fi

mkdir -p dist
archive="dist/LabelVoice-source-$(git rev-parse --short HEAD).zip"
git archive --format=zip --prefix=LabelVoice/ --output="$archive" HEAD
sha256sum "$archive" | tee "$archive.sha256"
echo "Created $archive (no .env files, credentials, node_modules, or runtime artifacts)."
