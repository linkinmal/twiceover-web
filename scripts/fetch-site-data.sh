#!/usr/bin/env bash
#
# Puts the site's data in place from one commit of this repository's `site-data` branch (ADR 1211 Decision 1;
# Security's S4 and S5 on stock-analyst-platform#4767), and says which commit. The two folders it fills are not on
# `main`, so ci.yml's build and verify jobs each run it, and so does every other workflow that reads them.
#
# The commit is always the head of that branch, read here. It is never handed in: GitHub can serve a stranger's commit
# by its id, from a fork. BUILT_DATA, in the verify job, is the commit the build says it used, and is only compared: a
# build made from other data than the data judged here does not pass.
#
# It takes plain files (mode 100644) at the listed paths, and refuses the whole commit over anything else in it, before
# it changes a file here. What is inside the files is ci/check-site-data.mjs's to judge.
#
# usage: fetch-site-data.sh [--if-missing] [remote]
#   --if-missing  does nothing when both report files are here. `npm run dev`, `build` and `test` pass it, so a new
#                 worktree works at once and CI builds from the commit it fetched and named. It never freshens a copy.
#   remote        default: this repository's origin; no workflow passes one
set -euo pipefail
cd "$(dirname "$0")/.."
export GIT_TERMINAL_PROMPT=0

reports=(report-moves/reports.json report-moves/answer.json)
if [ "${1:-}" = --if-missing ]; then
  shift
  if [ -f "src/data/${reports[0]}" ] && [ -f "src/data/${reports[1]}" ]; then exit 0; fi
fi
remote="${1:-$(git remote get-url origin)}"
branch=site-data
# PROOF, never to merge (stock-analyst-platform#4766): this one pull request reads a throwaway branch of bad data.
if [ "${GITHUB_HEAD_REF:-}" = proof/buy-now ]; then branch=proof/data; fi
max_bytes=262144
paths='^(report-moves/(reports|answer)\.json|analysis/[A-Z]{1,6}\.json)$'

refuse() {
  echo "$1 Refusing." >&2
  exit 1
}

copy="$(mktemp -d)"
trap 'rm -rf "$copy"' EXIT
git init -q --bare "$copy"
git -C "$copy" fetch -q --depth 1 --no-tags "$remote" "refs/heads/${branch}" || refuse "Could not read the site-data branch."
commit="$(git -C "$copy" rev-parse FETCH_HEAD)"

tree="$(git -C "$copy" ls-tree -r -l "$commit")"
[ -n "$tree" ] || refuse "Data commit ${commit} is empty."
while IFS=$'\t' read -r entry path; do
  read -r mode type _ size <<< "$entry"
  [[ "$path" =~ $paths ]] || refuse "Data commit ${commit} holds a file that is not on the list."
  [ "$mode" = 100644 ] && [ "$type" = blob ] || refuse "In data commit ${commit}, ${path} is not a plain file."
  [ "$size" -le "$max_bytes" ] || refuse "In data commit ${commit}, ${path} is ${size} bytes, more than ${max_bytes}."
done <<< "$tree"
for path in "${reports[@]}"; do
  git -C "$copy" cat-file -e "${commit}:${path}" 2> /dev/null || refuse "Data commit ${commit} has no ${path}."
done
if [ -n "${BUILT_DATA:-}" ] && [ "$BUILT_DATA" != "$commit" ]; then
  refuse "The site was built from data commit ${BUILT_DATA}, and the data is now at ${commit}. Re-run all jobs."
fi
if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "commit=${commit}" >> "$GITHUB_OUTPUT"; fi

rm -rf src/data/report-moves src/data/analysis
mkdir -p src/data/report-moves src/data/analysis
while IFS=$'\t' read -r entry path; do
  git -C "$copy" cat-file blob "${commit}:${path}" > "src/data/${path}"
done <<< "$tree"
echo "▸ The site's data is commit ${commit}."
