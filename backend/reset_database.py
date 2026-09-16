"""
Script to reset the entire database by dropping all tables
"""
import os
import django

# Set up Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

# After Django is set up, import what we need
from django.db import connection

def reset_database():
    """Drop all tables in the database"""
    cursor = connection.cursor()
    
    # Disable foreign key checks for PostgreSQL
    cursor.execute('SET CONSTRAINTS ALL DEFERRED;')
    
    # Get all tables in the public schema (excludes system tables)
    cursor.execute("""
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public';
    """)
    
    tables = [row[0] for row in cursor.fetchall()]
    
    print(f"Found {len(tables)} tables to drop")
    
    # Drop all tables using CASCADE to handle dependencies
    for table in tables:
        print(f"Dropping {table}")
        try:
            cursor.execute(f'DROP TABLE IF EXISTS "{table}" CASCADE;')
            print(f"  - {table} dropped successfully")
        except Exception as e:
            print(f"  - Error dropping {table}: {e}")
    
    # Re-enable foreign key checks
    cursor.execute('SET CONSTRAINTS ALL IMMEDIATE;')
    
    connection.commit()
    print("\nDatabase reset complete. You can now run makemigrations and migrate.")

if __name__ == '__main__':
    confirmation = input("WARNING: This will drop ALL tables in the database. Type 'YES' to continue: ")
    if confirmation == 'YES':
        reset_database()
    else:
        print("Operation cancelled.") 