"""
Core application package for JEC Control.
"""

# Import Celery app to ensure it's loaded when Django starts
try:
    from .celery import app as celery_app
    __all__ = ['celery_app', 'default_app_config']
except ImportError:
    __all__ = ['default_app_config']

# Set default AppConfig to use our custom one that starts the scheduler
default_app_config = 'core.apps.CoreConfig'
