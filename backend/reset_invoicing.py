"""
Script to reset the invoicing app database tables
"""
import os
import django

# Set up Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

# After Django is set up, import what we need
from django.db import connection

# List of tables to drop - excluding django_migrations which was causing issues
TABLES_TO_DROP = [
    'invoicing_invoiceline',
    'invoicing_paymentline',
    'invoicing_paymentrecord',
    'invoicing_invoice',
    'invoicing_paymentbatch',
    'invoicing_advance',
    'invoicing_suppliercontact',
    'invoicing_supplierbankaccount',
    'invoicing_supplier',
    'invoicing_companycontact',
    'invoicing_companybankaccount',
    'invoicing_company',
    'invoicing_vatrate',
    'invoicing_glaccount',
    'invoicing_article',
    'invoicing_currency',
]

def table_exists(table_name, cursor):
    """Check if a table exists in the database"""
    cursor.execute("""
        SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_name = %s
        );
    """, [table_name])
    return cursor.fetchone()[0]

def reset_tables():
    """Drop all tables related to the invoicing app"""
    cursor = connection.cursor()
    
    # Disable foreign key checks for PostgreSQL
    cursor.execute('SET CONSTRAINTS ALL DEFERRED;')
    
    print("Dropping tables...")
    for table in TABLES_TO_DROP:
        if table_exists(table, cursor):
            print(f"Dropping {table}")
            try:
                cursor.execute(f'DROP TABLE IF EXISTS "{table}" CASCADE;')
                print(f"  - {table} dropped successfully")
            except Exception as e:
                print(f"  - Error dropping {table}: {e}")
        else:
            print(f"  - {table} does not exist, skipping")
    
    # Re-enable foreign key checks
    cursor.execute('SET CONSTRAINTS ALL IMMEDIATE;')
    
    print("\nRemoving migrations records")
    try:
        # Only delete the migration records for the invoicing app, not the table itself
        if table_exists('django_migrations', cursor):
            cursor.execute('DELETE FROM django_migrations WHERE app = %s', ['invoicing'])
            print("  - Migration records removed successfully")
        else:
            print("  - django_migrations table does not exist, skipping")
    except Exception as e:
        print(f"  - Error removing migration records: {e}")
    
    connection.commit()
    print("\nDatabase reset complete. You can now run makemigrations and migrate.")

if __name__ == '__main__':
    reset_tables() 