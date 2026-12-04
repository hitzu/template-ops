#!/usr/bin/env bash
# Creates or updates the factory labels in the issues repository from .github/labels.yml.
# Usage: scripts/bootstrap.sh [owner/repo]   (defaults to issues_repo in factory.yaml)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
repo="${1:-$(sed -n 's/^issues_repo:[[:space:]]*//p' "$root/factory.yaml" 2>/dev/null | tr -d '"' | head -1)}"
if [ -z "$repo" ]; then
  echo "No repository: pass owner/repo or set issues_repo in factory.yaml." >&2
  exit 2
fi

name="" color="" description=""
flush() {
  if [ -n "$name" ]; then
    gh label create "$name" -R "$repo" --color "$color" --description "$description" --force >/dev/null
    echo "label: $name"
  fi
}
while IFS= read -r line; do
  case "$line" in
    "- name: "*) flush; name="${line#- name: }"; color=""; description="" ;;
    *"color: "*) color="$(echo "${line#*color: }" | tr -d '"')" ;;
    *"description: "*) description="${line#*description: }" ;;
  esac
done < "$root/.github/labels.yml"
flush
