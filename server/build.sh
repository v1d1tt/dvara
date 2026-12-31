#!/bin/sh
# Vercel runs this after it installed the packages. Only the live site changes the tables:
# a preview uses the same database, and it must not change it before the merge.
set -eu
if [ "${VERCEL_ENV:-}" != production ]; then
  echo "Not the live site: no migration."
  exit 0
fi
# Migrations take the direct address, as Neon advises: some of them need one session that stays.
DATABASE_URL="$DATABASE_URL_UNPOOLED" python manage.py migrate --no-input
