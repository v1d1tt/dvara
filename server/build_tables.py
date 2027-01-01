"""Changes the tables in the build on Vercel: on the live site, and on a preview with a copy.

Neon gives each preview a copy of the live database. If somebody turns this off, a preview gets
the address of the live database again, and a branch could change the live tables before its
merge. So a preview needs a proof first. Each live build writes the host of its database into a
small table, and a copy has this row too. Another host in the row than our own: this is a copy.
The same host, no row or no database: no change.

The output never names a host: the build log is not the place for it.
"""

import os
from urllib.parse import urlsplit

import django
from django.core.management import call_command
from django.db import DatabaseError, connection, transaction


def host_of(address: str) -> str:
    """The pooled and the direct address of one database count as the same."""
    first, dot, rest = (urlsplit(address).hostname or "").partition(".")
    return first.removesuffix("-pooler") + dot + rest


def remember_live_host(host: str) -> None:
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("CREATE TABLE IF NOT EXISTS live_database (host text NOT NULL)")
        cursor.execute("DELETE FROM live_database")
        cursor.execute("INSERT INTO live_database (host) VALUES (%s)", [host])


def is_a_copy(host: str) -> bool:
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT host FROM live_database")
            saved = cursor.fetchall()
    except DatabaseError:
        return False
    return bool(host) and len(saved) == 1 and bool(saved[0][0]) and saved[0][0] != host


def change_tables(where: str, address: str) -> str:
    host = host_of(address)
    if where == "production":
        call_command("migrate", interactive=False)
        remember_live_host(host)
        return "Live site: the tables are up to date."
    if where == "preview" and is_a_copy(host):
        call_command("migrate", interactive=False)
        return "Preview with its own copy: the tables are up to date."
    return "No proof that this is a copy of the live database: the tables stay as they are."


if __name__ == "__main__":
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    django.setup()
    print(change_tables(os.environ.get("VERCEL_ENV", ""), os.environ["DATABASE_URL"]))
