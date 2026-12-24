#!/usr/bin/env bash
#
# Puts the site's data in place from one commit of the data repository (ADR 1211 Decision 1; Security's S4 and S5 on
# stock-analyst-platform#4767), and says which commit. ci.yml's build and verify jobs each run it.
#
# The commit is always the head of that repository's main, read here. It is never handed in: GitHub can serve a
# stranger's commit by its id, from a fork. BUILT_DATA, in the verify job, is the commit the build says it used, and is
# only compared: a build made from other data than the data judged here does not pass.
#
# It takes plain files (mode 100644) at the listed paths, and refuses the whole commit over anything else in it, before
# it changes a file here. What is inside the files is ci/check-site-data.mjs's to judge.
#
# usage: fetch-site-data.sh [remote]   (default: SITE_DATA_REMOTE in site-data-remote.sh; ci.yml passes none)
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/site-data-remote.sh
export GIT_TERMINAL_PROMPT=0

remote="${1:-$SITE_DATA_REMOTE}"
max_bytes=262144
paths='^(report-moves/(reports|answer)\.json|analysis/[A-Z]{1,6}\.json)$'

refuse() {
  echo "$1 Refusing." >&2
  exit 1
}
done_with() {
  if [ -n "${BUILT_DATA:-}" ] && [ "$BUILT_DATA" != "$1" ]; then
    refuse "The site was built from data commit ${BUILT_DATA}, and the data is now at $1. Re-run all jobs."
  fi
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "commit=$1" >> "$GITHUB_OUTPUT"; fi
}

if [ -z "$remote" ]; then
  done_with committed
  echo "▸ The site's data is what is committed here."
  exit 0
fi

copy="$(mktemp -d)"
trap 'rm -rf "$copy"' EXIT
git init -q --bare "$copy"
git -C "$copy" fetch -q --depth 1 --no-tags "$remote" refs/heads/main || refuse "Could not read the main of the data repository."
commit="$(git -C "$copy" rev-parse FETCH_HEAD)"

tree="$(git -C "$copy" ls-tree -r -l "$commit")"
[ -n "$tree" ] || refuse "Data commit ${commit} is empty."
while IFS=$'\t' read -r entry path; do
  read -r mode type _ size <<< "$entry"
  [[ "$path" =~ $paths ]] || refuse "Data commit ${commit} holds a file that is not on the list."
  [ "$mode" = 100644 ] && [ "$type" = blob ] || refuse "In data commit ${commit}, ${path} is not a plain file."
  [ "$size" -le "$max_bytes" ] || refuse "In data commit ${commit}, ${path} is ${size} bytes, more than ${max_bytes}."
done <<< "$tree"
for path in report-moves/reports.json report-moves/answer.json; do
  git -C "$copy" cat-file -e "${commit}:${path}" 2> /dev/null || refuse "Data commit ${commit} has no ${path}."
done
done_with "$commit"

rm -rf src/data/report-moves src/data/analysis
mkdir -p src/data/report-moves src/data/analysis
while IFS=$'\t' read -r entry path; do
  git -C "$copy" cat-file blob "${commit}:${path}" > "src/data/${path}"
done <<< "$tree"
echo "▸ The site's data is commit ${commit}."
