#!/bin/sh
# Single-container start for Render's free tier: migrate, seed, then run the worker under a
# restart loop next to the API. The API is the foreground process Render health-checks.
set -e
pnpm --filter @lomi/db migrate:deploy
pnpm --filter @lomi/api seed
(
  while true; do
    node apps/worker/dist/main.js || true
    echo "worker exited; restarting in 2s" >&2
    sleep 2
  done
) &
exec node apps/api/dist/main.js
