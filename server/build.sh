#!/bin/sh
# Vercel runs this after it installed the packages. `build_tables.py` decides if the tables
# of this database may change, and changes them.
set -eu
# Migrations take the direct address, as Neon advises: some of them need one session that stays.
DATABASE_URL="$DATABASE_URL_UNPOOLED" python build_tables.py
