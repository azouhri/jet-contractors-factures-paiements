from django.db.models.signals import post_save
from django.dispatch import receiver
from django.contrib.auth import get_user_model
import logging
from core.notifications import send_notification

User = get_user_model()
logger = logging.getLogger(__name__)

@receiver(post_save, sender=User)
def create_welcome_notification(sender, instance, created, **kwargs):
    """
    Create a welcome notification for newly registered users.
    """
    if created:
        try:
            user_id = instance.id
            
            send_notification(
                user_id=user_id,
                title="Bienvenue sur Jet Contractors",
                content=f"Bienvenue, {instance.get_short_name()} ! Votre compte a été créé.",
                notification_type="system",
                payload={
                    "welcome": True,
                    "user_id": user_id,
                    "email": instance.email
                }
            )
            
            logger.info(f"Welcome notification created for user {instance.email}")
            
        except Exception as e:
            logger.error(f"Failed to create welcome notification for user {instance.email}: {str(e)}") 