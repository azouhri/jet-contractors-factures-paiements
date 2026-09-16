"""
ASGI config for the project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/5.2/howto/deployment/asgi/
"""

import os
import sys
import django

# Print diagnostic info
settings_module = os.environ.get('DJANGO_SETTINGS_MODULE', 'core.settings').strip()
print(f"Using settings module: '{settings_module}'")

os.environ['DJANGO_SETTINGS_MODULE'] = settings_module

try:
    django.setup()  # Setup Django first before importing models
    print("Django setup completed successfully")
except Exception as e:
    print(f"Django setup error: {e}")
    raise

# Import Django ASGI application
from django.core.asgi import get_asgi_application

application = get_asgi_application()
