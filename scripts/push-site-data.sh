#!/usr/bin/env bash
#
# Pushes the two report files to this repository's `site-data` branch, and nothing else (ADR 1211 Decision 1). Run by
# .github/workflows/site-data.yml, on the only step that holds a token that can write, after the judge has passed the
# files. It installs nothing and runs nothing it was handed.
#
#   push-site-data.sh <the judged data folder> <the commit message's file> [remote]
#   env: SITE_DATA_TOKEN, the job's own token; DATA_COMMIT, the commit the files were made from
#
# With no message there is nothing to push. It pushes only on top of DATA_COMMIT: if a person changed the data since,
# it stops, and the next run starts from theirs. Never a forced push. git asks a helper for the token when the server
# wants one, so the token is in no argument, address or file.
set -euo pipefail

data="$1"
message="$2"
remote="${3:-https://github.com/linkinmal/twiceover-web.git}"
files=(report-moves/reports.json report-moves/answer.json)

if [ ! -s "$message" ]; then
  echo "Nothing to push."
  exit 0
fi
if [ -z "${SITE_DATA_TOKEN:-}" ] || [ -z "${DATA_COMMIT:-}" ]; then
  echo "SITE_DATA_TOKEN or DATA_COMMIT is not set. Refusing." >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cat > "$work/askpass" << 'ASKPASS'
#!/bin/sh
case "$1" in
  Username*) echo x-access-token ;;
  *) printf '%s\n' "$SITE_DATA_TOKEN" ;;
esac
ASKPASS
chmod 700 "$work/askpass"
export SITE_DATA_TOKEN GIT_ASKPASS="$work/askpass" GIT_TERMINAL_PROMPT=0

# credential.helper is emptied so that no helper of the machine's own answers first or keeps the token.
git -c credential.helper= clone -q --depth 1 --branch site-data --single-branch "$remote" "$work/repo"
head="$(git -C "$work/repo" rev-parse HEAD)"
if [ "$head" != "$DATA_COMMIT" ]; then
  echo "The data is now at ${head}, and these files were made from ${DATA_COMMIT}. The next run starts from it. Refusing." >&2
  exit 1
fi

for f in "${files[@]}"; do cp "$data/$f" "$work/repo/$f"; done
git -C "$work/repo" add -- "${files[@]}"
if git -C "$work/repo" diff --cached --quiet; then
  echo "The data already holds this."
  exit 0
fi
git -C "$work/repo" -c user.name=twiceover-site-data -c user.email=support@twiceover.io commit -q -F "$(cd "$(dirname "$message")" && pwd)/$(basename "$message")"
git -C "$work/repo" -c credential.helper= push -q origin HEAD:refs/heads/site-data
echo "Pushed $(git -C "$work/repo" rev-parse HEAD): $(cat "$message")"
