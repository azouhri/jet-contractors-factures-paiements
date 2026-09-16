import logging
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.apps import apps
from django.contrib.auth import get_user_model
from .services import NotificationService

logger = logging.getLogger(__name__)
User = get_user_model()

# These imports will be attempted only if the models are available
# This prevents circular imports and allows the notification app to work
# even without the invoicing app installed
try:
    Invoice = apps.get_model('invoicing', 'Invoice')
    PaymentRecord = apps.get_model('invoicing', 'PaymentRecord')
    INVOICING_AVAILABLE = True
except Exception:
    INVOICING_AVAILABLE = False

if INVOICING_AVAILABLE:
    @receiver(post_save, sender=Invoice)
    def create_invoice_notification(sender, instance, created, **kwargs):
        """
        Create notification when invoice is created or status changes
        Using this signal to selectively notify the specific users involved,
        while role-based notifications are sent by other functions.
        """
        try:
            # For a new invoice being created
            if created:
                # Notifications for a new invoice are handled in the serializer's create method
                # We will only notify the creator here to avoid duplication
                username = instance.created_by.get_username() if instance.created_by else None
                
                # Only notify the creator if we have a user
                if instance.created_by:
                    NotificationService.create_invoice_notification(
                        user_id=instance.created_by.id,
                        invoice_number=instance.invoice_number,
                        status=instance.status,
                        invoice_id=str(instance.id),
                        action="created",
                        username=username
                    )
                return
            
            # Skip if no previous status, or status has not changed
            if not hasattr(instance, '_previous_status') or instance._previous_status == instance.status:
                return
            
            # Only notify the user who made the transition
            username = None
            if hasattr(instance, '_user_id') and instance._user_id:
                try:
                    user = User.objects.filter(id=int(instance._user_id)).first()
                    if user:
                        username = user.get_username()
                        
                        # Only notify the user who made the change
                        NotificationService.create_invoice_notification(
                            user_id=user.id,
                            invoice_number=instance.invoice_number,
                            status=instance.status,
                            invoice_id=str(instance.id),
                            action="updated",
                            username=username
                        )
                except (ValueError, TypeError):
                    pass
                
            # Always notify the creator of the invoice about status changes
            # But only if they're not the one who made the change
            if instance.created_by and (not hasattr(instance, '_user_id') or 
                                       str(instance.created_by.id) != instance._user_id):
                NotificationService.create_invoice_notification(
                    user_id=instance.created_by.id,
                    invoice_number=instance.invoice_number,
                    status=instance.status,
                    invoice_id=str(instance.id),
                    action="updated",
                    username=username
                )
                
            logger.info(
                f"Created notification for invoice {instance.invoice_number} " 
                f"status change to {instance.status}"
            )
            
        except Exception as e:
            logger.error(f"Error creating invoice notification: {str(e)}")

    @receiver(post_save, sender=PaymentRecord)
    def create_payment_notification(sender, instance, created, **kwargs):
        """
        Create notification when payment is recorded.
        This signal handler only creates a notification for the creator of the payment.
        Role-based notifications are handled in the serializer's create method.
        """
        if not created:
            return  # Only trigger on new payments
            
        try:
            # Get username of payment creator
            username = instance.created_by.get_username() if instance.created_by else None
            
            # Get invoice number if available
            invoice_number = instance.invoice.invoice_number if instance.invoice else None
            
            # Only notify the payment creator (other notifications handled by serializer)
            if instance.created_by:
                payment_amount = f"{instance.amount} {instance.invoice.currency.code if instance.invoice and instance.invoice.currency else ''}"
                
                NotificationService.create_payment_notification(
                    user_id=instance.created_by.id,
                    payment_amount=payment_amount,
                    payment_id=str(instance.id),
                    invoice_id=str(instance.invoice.id) if instance.invoice else None,
                    invoice_number=invoice_number,
                    action="received",
                    username=username
                )
                
                logger.info(f"Created notification for payment creator about payment {instance.id}")
            
        except Exception as e:
            logger.error(f"Error creating payment notification: {str(e)}") 