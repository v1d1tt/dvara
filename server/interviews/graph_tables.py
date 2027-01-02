"""The tables of LangGraph. They have no link to an interview, so the database keeps them tidy.

Django runs this after each `migrate`: in the build of the live site, in a preview with its own copy
and in the tests. `setup()` does only what a new version of LangGraph needs, and it builds an index
in a way that cannot run inside a transaction. So it is no normal migration.
"""

from typing import Any

import psycopg
from django.db import connections, transaction
from langgraph.checkpoint.postgres import PostgresSaver
from psycopg.rows import dict_row

TABLES = ("checkpoint_writes", "checkpoint_blobs", "checkpoints")

# An interview that is deleted or has its report needs no thread any more, whoever changed it.
TRIGGERS = """
CREATE OR REPLACE FUNCTION delete_graph_thread() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM checkpoint_writes WHERE thread_id = OLD.id::text;
    DELETE FROM checkpoint_blobs WHERE thread_id = OLD.id::text;
    DELETE FROM checkpoints WHERE thread_id = OLD.id::text;
    RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER thread_of_a_deleted_interview
    AFTER DELETE ON interviews_interview
    FOR EACH ROW EXECUTE FUNCTION delete_graph_thread();
CREATE OR REPLACE TRIGGER thread_of_a_finished_interview
    AFTER UPDATE OF state ON interviews_interview
    FOR EACH ROW WHEN (NEW.state = 'scored') EXECUTE FUNCTION delete_graph_thread();
"""


def connection_settings(using: str = "default") -> dict[str, Any]:
    """The address of the database for a connection of our own, as LangGraph needs it (ADR 0002)."""
    one = connections[using].settings_dict
    options = {name: value for name, value in one["OPTIONS"].items() if name != "pool"}
    return {
        **options,
        "dbname": one["NAME"],
        "user": one["USER"] or None,
        "password": one["PASSWORD"] or None,
        "host": one["HOST"] or None,
        "port": one["PORT"] or None,
        "application_name": "dvara-graph",
        "autocommit": True,
        # Neon's pooler gives the connection to somebody else after each transaction.
        "prepare_threshold": None,
        "row_factory": dict_row,
    }


def make_graph_tables(using: str, **_: object) -> None:
    with psycopg.connect(**connection_settings(using)) as connection:
        PostgresSaver(connection).setup()
        connection.execute(TRIGGERS)


def delete_lost_threads() -> int:
    """A server that stops in the last moment of an interview can leave a thread behind. And a
    report starts without the old thread, so one that waits for its page needs none."""
    with transaction.atomic(), connections["default"].cursor() as cursor:
        threads = 0
        for table in TABLES:
            cursor.execute(
                f"DELETE FROM {table} WHERE NOT EXISTS (SELECT 1 FROM interviews_interview"  # noqa: S608
                f" WHERE id::text = {table}.thread_id AND state IN ('listening', 'thinking'))"
            )
            threads += cursor.rowcount
        return threads
