#!/bin/sh
set -e

# The web container applies pending migrations and the reference data (safe to
# re-run) before it serves. If either fails the container never turns healthy
# and the old one keeps the traffic. The worker waits for web to be healthy.
if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  (cd /migrate && node_modules/.bin/prisma7 migrate deploy && node_modules/.bin/tsx prisma/seed/index.ts)
fi

exec "$@"
