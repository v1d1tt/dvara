from django.db import migrations


class Migration(migrations.Migration):
    """The guide of an opening cannot change after its lock, also not with SQL. Every change of a
    row goes through this trigger: an UPDATE, an upsert and a MERGE. Deleting a row stays free, so
    a team, an opening and a person can still be deleted. Other columns stay free too: the state,
    the details and the link to a person who leaves."""

    dependencies = [("hiring", "0001_initial")]

    operations = [
        migrations.RunSQL(
            sql="""
                CREATE FUNCTION hiring_keep_locked_guide() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    IF OLD.locked_at IS NOT NULL AND (
                        NEW.guide IS DISTINCT FROM OLD.guide
                        OR NEW.guide_version IS DISTINCT FROM OLD.guide_version
                        OR NEW.locked_at IS DISTINCT FROM OLD.locked_at
                        OR NEW.id IS DISTINCT FROM OLD.id
                    ) THEN
                        RAISE EXCEPTION 'the guide of this opening is locked'
                            USING ERRCODE = 'restrict_violation';
                    END IF;
                    RETURN NEW;
                END
                $$;
                CREATE TRIGGER hiring_opening_locked BEFORE UPDATE ON hiring_opening
                FOR EACH ROW EXECUTE FUNCTION hiring_keep_locked_guide();
            """,
            reverse_sql="""
                DROP TRIGGER hiring_opening_locked ON hiring_opening;
                DROP FUNCTION hiring_keep_locked_guide();
            """,
        ),
    ]
