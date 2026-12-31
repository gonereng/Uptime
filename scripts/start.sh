#!/bin/sh
# Container entry: `start.sh app` (default), `start.sh worker` or `start.sh migrate`.
set -e
case "${1:-app}" in
  app)
    # migrations are idempotent; set RUN_MIGRATIONS=false to run them separately
    if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then node --import tsx scripts/migrate.ts; fi
    exec node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
    ;;
  worker) exec node --import tsx worker/index.ts ;;
  migrate) exec node --import tsx scripts/migrate.ts ;;
  *) exec "$@" ;;
esac
