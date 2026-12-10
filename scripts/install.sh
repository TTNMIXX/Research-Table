#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLUGINS_ROOT="${HOME}/.gemini/config/plugins"
OLD_DIR="${PLUGINS_ROOT}/agy-experiment-board"
TARGET_DIR="${PLUGINS_ROOT}/research-table"

mkdir -p "${PLUGINS_ROOT}"

if [ -L "${OLD_DIR}" ] || [ -e "${OLD_DIR}" ]; then
  echo "Removing legacy agy-experiment-board installation at ${OLD_DIR} ..."
  rm -rf "${OLD_DIR}"
fi

if [ -L "${TARGET_DIR}" ] || [ -e "${TARGET_DIR}" ]; then
  echo "Removing existing installation at ${TARGET_DIR} ..."
  rm -rf "${TARGET_DIR}"
fi

# Default to file copy so directory scanners (e.g. Go os.DirEntry.IsDir) reliably detect the plugin
if [ "${1:-}" = "--link" ]; then
  ln -s "${REPO_ROOT}" "${TARGET_DIR}"
  echo "Symlinked ${TARGET_DIR} -> ${REPO_ROOT}"
else
  mkdir -p "${TARGET_DIR}"
  for entry in plugin.json mcp_config.json README.md README_EN.md CHANGELOG.md LICENSE assets dist skills examples; do
    if [ -e "${REPO_ROOT}/${entry}" ]; then
      cp -R "${REPO_ROOT}/${entry}" "${TARGET_DIR}/"
    fi
  done
  echo "Installed Research-Table bundle to ${TARGET_DIR}"
fi

echo "Done! Open Antigravity Side Pane (+) -> Research-Table."
