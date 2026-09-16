"""
Create the role groups the whole application relies on.

Permissions (invoicing/permissions.py) and the frontend (useRole) check membership of the
groups assistant / accountant / manager / treasury / reader, but until now only 'reader'
was created (0002). On a fresh database the admin could therefore not assign any role.
"""

from django.db import migrations

ROLE_GROUPS = ['assistant', 'accountant', 'manager', 'treasury', 'reader']


def create_role_groups(apps, schema_editor):
    Group = apps.get_model('auth', 'Group')
    for name in ROLE_GROUPS:
        Group.objects.get_or_create(name=name)


def noop(apps, schema_editor):
    pass  # keep the groups on rollback: users may already be assigned to them


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0002_add_reader_group'),
        ('auth', '0012_alter_user_first_name_max_length'),
    ]

    operations = [
        migrations.RunPython(create_role_groups, noop),
    ]
