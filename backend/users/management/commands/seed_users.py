"""
Seed test users, one pair per role, and put them in their role group.

    python manage.py seed_users                # default password: test123
    python manage.py seed_users --password X   # choose the password
    python manage.py seed_users --reset        # also reset the password of existing seeded users

The admin account (admin@jet-contractors.bj, see users/accounts.py) is created only if no
administrator exists; to change its password use `python manage.py changepassword <email>`.
"""

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand
from django.db import transaction

from users.accounts import ADMIN_EMAIL, SEED_COUNT, SEED_ROLES, admin_user, seed_email

User = get_user_model()

ROLES = SEED_ROLES


class Command(BaseCommand):
    help = 'Seeds the database with test users of different roles (assigned to their group)'

    def add_arguments(self, parser):
        parser.add_argument('--password', default='test123', help='Password for the seeded users (default: test123)')
        parser.add_argument('--reset', action='store_true', help='Reset the password of seeded users that already exist')

    def handle(self, *args, **options):
        password = options['password']
        reset = options['reset']
        self.stdout.write('Seeding users...')

        with transaction.atomic():
            if admin_user() is not None:
                self.stdout.write(self.style.WARNING('Admin user already exists. Skipping (use changepassword to reset it).'))
            else:
                admin = User.objects.create_superuser(email=ADMIN_EMAIL, name='Admin User', password=password)
                self.stdout.write(self.style.SUCCESS(f'Created admin user: {admin.email}'))

            for role in ROLES:
                group, _ = Group.objects.get_or_create(name=role)
                for i in range(1, SEED_COUNT + 1):
                    email = seed_email(role, i)
                    user = User.objects.filter(email=email).first()
                    if user is None:
                        user = User.objects.create_user(email=email, name=f'{role.capitalize()} {i}', password=password)
                        self.stdout.write(self.style.SUCCESS(f'Created {role} user: {email}'))
                    elif reset:
                        user.set_password(password)
                        user.is_active = True
                        user.save()
                        self.stdout.write(self.style.SUCCESS(f'Reset password of {email}'))
                    else:
                        self.stdout.write(self.style.WARNING(f'User {email} already exists. Skipping.'))
                    if not user.groups.filter(name=role).exists():
                        user.groups.add(group)
                        self.stdout.write(f'  -> added {email} to group {role}')

        self.stdout.write(self.style.SUCCESS('Users seeded successfully!'))
