from django.core.management.base import BaseCommand
from django.core.management import call_command

class Command(BaseCommand):
    help = 'Wipes all data and reseeds the database with test data'

    def add_arguments(self, parser):
        parser.add_argument(
            '--keep-users',
            action='store_true',
            help='Keep existing user accounts when wiping data',
        )
        parser.add_argument(
            '--skip-transactional',
            action='store_true',
            help='Skip seeding transactional data (invoices, payments, advances)',
        )
        parser.add_argument(
            '--skip-confirm',
            action='store_true',
            help='Skip confirmation prompts (use with caution!)',
        )
        parser.add_argument(
            '--only-seed',
            action='store_true',
            help='Only seed data, skip wiping the database',
        )
        parser.add_argument(
            '--only-transactional',
            action='store_true',
            help='Only seed transactional data (invoices, payments, advances)',
        )

    def handle(self, *args, **kwargs):
        keep_users = kwargs.get('keep_users', False)
        skip_transactional = kwargs.get('skip_transactional', False)
        skip_confirm = kwargs.get('skip_confirm', False)
        only_seed = kwargs.get('only_seed', False)
        only_transactional = kwargs.get('only_transactional', False)
        
        # Override behavior for only_seed
        if only_seed:
            keep_users = True  # Don't wipe users when only seeding
        
        # Override behavior for only_transactional
        if only_transactional:
            only_seed = True  # Only seed mode is implied
            keep_users = True  # Don't wipe users
            skip_transactional = False  # Ensure transactional data is seeded
        
        self.stdout.write(self.style.WARNING('=== DATABASE RESET AND SEED PROCESS ==='))
        self.stdout.write('This command will:')
        
        if not only_seed:
            self.stdout.write('1. Wipe all transactional data')
            self.stdout.write('2. Wipe all reference data')
            if not keep_users:
                self.stdout.write('3. Wipe all user accounts (except superuser)')
        
        if not keep_users and not only_transactional:
            self.stdout.write(f'4. Seed users{" (skipped if --keep-users)" if keep_users else ""}')
        
        if not only_transactional:
            self.stdout.write('5. Seed reference data (currencies, GL accounts, etc.)')
        
        if not skip_transactional:
            self.stdout.write('6. Seed transactional data (invoices, payments, advances)')
        
        if not skip_confirm:
            confirm = input('Are you sure you want to continue? (yes/no): ')
            if confirm.lower() not in ('yes', 'y'):
                self.stdout.write(self.style.SUCCESS('Operation cancelled.'))
                return
        
        # Wipe data if not in only-seed mode
        if not only_seed:
            # Step 1-3: Wipe data
            self.stdout.write(self.style.NOTICE('=== STEP 1-3: WIPING DATA ==='))
            wipe_options = []
            wipe_options.append('--all')  # Always wipe all data
            if keep_users:
                wipe_options.append('--keep-users')
            if skip_confirm:
                wipe_options.append('--skip-confirm')
            
            try:
                call_command('wipe_data', *wipe_options)
            except Exception as e:
                self.stdout.write(self.style.ERROR(f'Error wiping data: {str(e)}'))
                return
        else:
            self.stdout.write(self.style.NOTICE('=== SKIPPING DATA WIPE (--only-seed) ==='))
        
        # Seed users if needed
        if not keep_users and not only_transactional:
            self.stdout.write(self.style.NOTICE('=== STEP 4: SEEDING USERS ==='))
            try:
                call_command('seed_users')
            except Exception as e:
                self.stdout.write(self.style.ERROR(f'Error seeding users: {str(e)}'))
                return
        else:
            if not only_transactional:
                self.stdout.write(self.style.NOTICE('=== STEP 4: SKIPPING USER SEED (--keep-users) ==='))
        
        # Seed reference data if not only seeding transactional
        if not only_transactional:
            self.stdout.write(self.style.NOTICE('=== STEP 5: SEEDING REFERENCE DATA ==='))
            try:
                call_command('seed_data')
            except Exception as e:
                self.stdout.write(self.style.ERROR(f'Error seeding reference data: {str(e)}'))
                return
        else:
            self.stdout.write(self.style.NOTICE('=== STEP 5: SKIPPING REFERENCE DATA (--only-transactional) ==='))
        
        # Seed transactional data
        if not skip_transactional:
            self.stdout.write(self.style.NOTICE('=== STEP 6: SEEDING TRANSACTIONAL DATA ==='))
            try:
                call_command('seed_invoices')
            except Exception as e:
                self.stdout.write(self.style.ERROR(f'Error seeding transactional data: {str(e)}'))
                return
        else:
            self.stdout.write(self.style.NOTICE('=== STEP 6: SKIPPING TRANSACTIONAL DATA (--skip-transactional) ==='))
        
        self.stdout.write(self.style.SUCCESS('=== DATABASE RESET AND SEED COMPLETE ===')) 