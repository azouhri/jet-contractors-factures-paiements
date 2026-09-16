from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.db import transaction

from users.accounts import seed_email

User = get_user_model()

class Command(BaseCommand):
    help = 'Seeds only treasury users without affecting existing users'

    def handle(self, *args, **kwargs):
        self.stdout.write('Seeding treasury users...')
        
        # Create treasury users
        for i in range(1, 3):
            email = seed_email('treasury', i)
            if User.objects.filter(email=email).exists():
                self.stdout.write(self.style.WARNING(f'User {email} already exists. Skipping.'))
            else:
                with transaction.atomic():
                    user = User.objects.create_user(
                        email=email,
                        name=f'Treasury {i}',
                        password='test123'
                    )
                    self.stdout.write(self.style.SUCCESS(f'Created treasury user: {user.email}'))
        
        self.stdout.write(self.style.SUCCESS('Treasury users seeded successfully!')) 