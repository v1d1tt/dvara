from django.db import migrations


class Migration(migrations.Migration):
    """The owner of a team always has a membership in it. Django has no word for a link with two
    columns. The rule is checked at the end of a transaction, so a team and its first membership
    can be made together."""

    dependencies = [("teams", "0001_initial")]

    operations = [
        migrations.RunSQL(
            sql="""
                ALTER TABLE teams_team ADD CONSTRAINT team_owner_is_a_member
                FOREIGN KEY (id, owner_id) REFERENCES teams_membership (team_id, person_id)
                DEFERRABLE INITIALLY DEFERRED
            """,
            reverse_sql="ALTER TABLE teams_team DROP CONSTRAINT team_owner_is_a_member",
        ),
    ]
