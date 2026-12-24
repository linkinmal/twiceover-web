#!/usr/bin/env bash
#
# The deploy ships only a site built from the data repository's newest commit (Security's S5 on
# stock-analyst-platform#4767). Re-running an old deploy after a figure was withdrawn would put it back, and
# assert-head-of-main.sh does not see that: the site's own commit has not moved. Fails, never skips.
#
# usage: assert-head-of-site-data.sh [remote]   (default: SITE_DATA_REMOTE; ci.yml passes none)
# env: VERIFIED_DATA, the commit the verify job judged
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/site-data-remote.sh
export GIT_TERMINAL_PROMPT=0

remote="${1:-$SITE_DATA_REMOTE}"
if [ -z "${VERIFIED_DATA:-}" ]; then
  echo "VERIFIED_DATA is not set; cannot tell which data was verified. Refusing." >&2
  exit 1
fi

if [ -z "$remote" ]; then
  head=committed
else
  head="$(git ls-remote "$remote" refs/heads/main | cut -f1)"
fi
if [ -z "$head" ]; then
  echo "Could not read the head of the data repository. Refusing." >&2
  exit 1
fi
if [ "$head" != "$VERIFIED_DATA" ]; then
  echo "The data verified is ${VERIFIED_DATA}, and it is now at ${head}. Start the workflow again. Refusing." >&2
  exit 1
fi

echo "▸ ${VERIFIED_DATA} is the site's current data."
