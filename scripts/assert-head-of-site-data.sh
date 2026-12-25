#!/usr/bin/env bash
#
# The deploy ships only a site built from the newest commit of the `site-data` branch (Security's S5 on
# stock-analyst-platform#4767). Re-running an old deploy after a figure was withdrawn would put it back, and
# assert-head-of-main.sh does not see that: the site's own commit has not moved. Fails, never skips.
#
# usage: assert-head-of-site-data.sh [remote]   (default: origin; ci.yml passes none)
# env: VERIFIED_DATA, the commit the verify job judged
set -euo pipefail
cd "$(dirname "$0")/.."
export GIT_TERMINAL_PROMPT=0

remote="${1:-origin}"
if [ -z "${VERIFIED_DATA:-}" ]; then
  echo "VERIFIED_DATA is not set; cannot tell which data was verified. Refusing." >&2
  exit 1
fi

head="$(git ls-remote "$remote" refs/heads/site-data | cut -f1)"
if [ -z "$head" ]; then
  echo "Could not read the head of the site-data branch. Refusing." >&2
  exit 1
fi
if [ "$head" != "$VERIFIED_DATA" ]; then
  echo "The data verified is ${VERIFIED_DATA}, and it is now at ${head}. Start the workflow again. Refusing." >&2
  exit 1
fi

echo "▸ ${VERIFIED_DATA} is the site's current data."
