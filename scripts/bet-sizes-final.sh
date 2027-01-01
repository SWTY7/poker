#!/usr/bin/env bash
# The final test of the bigger bets (docs/decisions/2027-01-01-bet-sizes.md), fixed before it is run.
# About 6 hours on one core, so 90 minutes on four. Safe to stop and start again. Not for the laptop.
# Usage: scripts/bet-sizes-final.sh [processes, default: one per core]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
JOBS="${1:-$(nproc)}"
BEFORE=f13eede # main before the change
[ -d bench-main ] || git worktree add --detach bench-main "$BEFORE"
[ "$(git -C bench-main rev-parse --short=7 HEAD)" = "$BEFORE" ] || { echo "bench-main is not at $BEFORE" >&2; exit 1; }

play() { node scripts/run.mjs scripts/benchmark-table.ts --deals=final4 --old=bench-main --label=bigger --jobs="$JOBS" "$@"; }

echo "== Bet sizes before"
cp scripts/bet-sizes.ts bench-main/scripts/bet-sizes.ts
(cd bench-main && node scripts/run.mjs scripts/bet-sizes.ts --games=40 --seed=9 --jobs="$JOBS")
echo "== Bet sizes after"
node scripts/run.mjs scripts/bet-sizes.ts --games=40 --seed=9 --jobs="$JOBS"
echo "== New bots against the ones before"
play --hero=new:cast --field=old:cast --heroes=3 --sessions=216
play --hero=new:cast --field=old:cast --heroes=3 --sessions=216 --stack=30
play --hero=new:macau --field=old:macau --heroes=3 --sessions=216
play --hero=new:sydney --field=old:sydney --heroes=3 --sessions=216
echo "== The good-cards-only script, before and after"
for city in lisbon sydney; do
  play --hero=abc --field=old:$city --sessions=200
  play --hero=abc --field=new:$city --sessions=200
done
