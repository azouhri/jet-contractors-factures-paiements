from django.db import migrations
from django.contrib.auth.models import Group


def create_reader_group(apps, schema_editor):
    # Create the reader group if it doesn't exist
    Group.objects.get_or_create(name='reader')


def remove_reader_group(apps, schema_editor):
    # Delete the reader group
    Group.objects.filter(name='reader').delete()


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(create_reader_group, remove_reader_group),
    ] 