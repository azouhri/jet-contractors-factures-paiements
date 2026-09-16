from .models import Notification
from django.contrib.auth import get_user_model
import logging
import json

User = get_user_model()
logger = logging.getLogger(__name__)

class NotificationService:
    """
    Service for creating and managing notifications
    """
    
    @classmethod
    def create_notification(cls, user_id, content, notification_type='system', reference_id=None, payload=None, action=''):
        """
        Create a new notification for a user
        
        Args:
            user_id: The ID of the user to notify
            content: The notification message
            notification_type: Type of notification (invoice, payment, system)
            reference_id: Optional ID for the referenced object (e.g. invoice ID)
            payload: Optional JSON data to include with the notification
            action: The action that triggered this notification (created, updated, etc.)
        
        Returns:
            Notification object if created, None otherwise
        """
        try:
            user = User.objects.get(id=user_id)
            
            if payload is None:
                payload = {}
                
            # Set action in payload
            payload['action'] = action
                    
            notification = Notification.objects.create(
                user=user,
                content=content,
                notification_type=notification_type,
                action=action,
                reference_id=reference_id,
                payload=payload
            )
            
            logger.info(f"Created notification for user {user_id}: {content}")
            
            return notification
            
        except User.DoesNotExist:
            logger.error(f"Cannot create notification: User {user_id} not found")
            return None
        except Exception as e:
            logger.error(f"Error creating notification: {str(e)}")
            return None
    
    @classmethod
    def get_notifications_for_user(cls, user_id, limit=50, unread_only=False):
        """
        Get recent notifications for a user
        
        Args:
            user_id: The ID of the user
            limit: Maximum number of notifications to return
            unread_only: If True, only return unread notifications
            
        Returns:
            QuerySet of Notification objects
        """
        try:
            query = Notification.objects.filter(user_id=user_id)
            
            # Filter for unread notifications if requested
            if unread_only:
                query = query.filter(read=False)
            
            # Always order by most recent first
            return query.order_by('-created_at')[:limit]
        except Exception as e:
            logger.error(f"Error fetching notifications: {str(e)}")
            return []
    
    @classmethod
    def get_unseen_count(cls, user_id):
        """
        Get count of unread notifications for a user
        
        Args:
            user_id: The ID of the user
            
        Returns:
            Count of unread notifications
        """
        try:
            return Notification.objects.filter(user_id=user_id, read=False).count()
        except Exception as e:
            logger.error(f"Error counting unseen notifications: {str(e)}")
            return 0
    
    @classmethod
    def mark_as_read(cls, notification_id):
        """
        Mark a notification as read
        
        Args:
            notification_id: The ID of the notification
            
        Returns:
            True if successful, False otherwise
        """
        try:
            notification = Notification.objects.get(id=notification_id)
            if notification.read:
                # Already read, no need to update
                return True
                
            notification.read = True
            notification.save()
            
            return True
        except Notification.DoesNotExist:
            logger.error(f"Cannot mark as read: Notification {notification_id} not found")
            return False
        except Exception as e:
            logger.error(f"Error marking notification as read: {str(e)}")
            return False
    
    @classmethod
    def create_invoice_notification(cls, user_id, invoice_number, status, invoice_id=None, action='updated', username=None):
        """
        Create an invoice-related notification
        
        Args:
            user_id: The ID of the user to notify
            invoice_number: The invoice number
            status: The invoice status
            invoice_id: The invoice ID for reference
            action: The action (created, updated, etc.)
            username: Name of the user who performed the action
            
        Returns:
            Notification object if created, None otherwise
        """
        # Create content with or without username
        if username and action == 'created':
            content = f"Invoice {invoice_number} created by {username}"
        elif username and action == 'updated':
            content = f"Invoice {invoice_number} status changed to {status} by {username}"
        elif action == 'created':
            content = f"Invoice {invoice_number} created"
        else:
            content = f"Invoice {invoice_number} status changed to {status}"
        
        payload = {
            "invoice_number": invoice_number,
            "current_status": status,
            "invoice_id": invoice_id
        }
        
        return cls.create_notification(
            user_id=user_id,
            content=content,
            notification_type='invoice',
            reference_id=invoice_id,
            payload=payload,
            action=action
        )
    
    @classmethod
    def create_payment_notification(cls, user_id, payment_amount, payment_id=None, invoice_id=None, invoice_number=None, action='created', username=None):
        """
        Create a payment-related notification
        
        Args:
            user_id: The ID of the user to notify
            payment_amount: The payment amount
            payment_id: The payment ID for reference
            invoice_id: Associated invoice ID if applicable
            invoice_number: Associated invoice number if applicable
            action: The action (created, updated, etc.)
            username: Name of the user who performed the action
            
        Returns:
            Notification object if created, None otherwise
        """
        # Create content with username information if available
        if username and invoice_number:
            content = f"Payment of {payment_amount} for invoice {invoice_number} {action} by {username}"
        elif invoice_number:
            content = f"Payment of {payment_amount} for invoice {invoice_number} {action}"
        elif username:
            content = f"Payment of {payment_amount} {action} by {username}"
        else:
            content = f"Payment of {payment_amount} {action}"
            
        payload = {
            "payment_amount": payment_amount,
            "payment_id": payment_id,
            "invoice_id": invoice_id,
            "invoice_number": invoice_number
        }
        
        return cls.create_notification(
            user_id=user_id,
            content=content,
            notification_type='payment',
            reference_id=payment_id,
            payload=payload,
            action=action
        )
        
    @classmethod
    def mark_all_as_read(cls, user_id):
        """
        Mark all notifications as read for a user
        
        Args:
            user_id: The ID of the user
            
        Returns:
            Number of notifications marked as read
        """
        try:
            # Get all unread notifications for the user
            unread_notifications = Notification.objects.filter(user_id=user_id, read=False)
            count = unread_notifications.count()
            
            if count > 0:
                # Mark them all as read
                unread_notifications.update(read=True)
                
                logger.info(f"Marked {count} notifications as read for user {user_id}")
                
            return count
        except Exception as e:
            logger.error(f"Error marking all notifications as read: {str(e)}")
            return 0
            
    @classmethod
    def delete_notification(cls, notification_id):
        """
        Delete a notification
        
        Args:
            notification_id: The ID of the notification
            
        Returns:
            User ID if successful, None otherwise
        """
        try:
            notification = Notification.objects.get(id=notification_id)
            user_id = notification.user.id
            
            # Delete the notification
            notification.delete()
            
            logger.info(f"Deleted notification {notification_id} for user {user_id}")
            
            return user_id
        except Notification.DoesNotExist:
            logger.error(f"Cannot delete: Notification {notification_id} not found")
            return None
        except Exception as e:
            logger.error(f"Error deleting notification: {str(e)}")
            return None 