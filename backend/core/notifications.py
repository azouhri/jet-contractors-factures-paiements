import os
import requests
import json
import logging
from typing import Dict, List, Any, Optional

logger = logging.getLogger(__name__)

class NotificationService:
    """
    Utility class for sending notifications via the internal notification system.
    """
    def __init__(self):
        pass

    def send_notification_to_user(self, user_id: int, title: str, content: str, 
                                 notification_type: str = 'system', 
                                 reference_id: Optional[str] = None,
                                 payload: Optional[Dict[str, Any]] = None) -> bool:
        """
        Send a notification to a single user.
        
        Args:
            user_id: The user ID of the recipient
            title: Notification title
            content: Notification content
            notification_type: Type of notification (invoice, payment, system)
            reference_id: Optional reference ID
            payload: Optional data payload
            
        Returns:
            bool: True if successful, False otherwise
        """
        try:
            from notifications.services import NotificationService as DBNotificationService
            
            if payload is None:
                payload = {}
                
            # Add title to payload
            payload['title'] = title
                
            notification = DBNotificationService.create_notification(
                user_id=user_id,
                content=content,
                notification_type=notification_type,
                reference_id=reference_id,
                payload=payload
            )
            
            return notification is not None
        except Exception as e:
            logger.error(f"Failed to send notification: {str(e)}")
            return False
            
    def send_notification_to_multiple_users(self, user_ids: List[int], title: str, 
                                           content: str, notification_type: str = 'system',
                                           reference_id: Optional[str] = None,
                                           payload: Optional[Dict[str, Any]] = None) -> bool:
        """
        Send a notification to multiple users.
        
        Args:
            user_ids: List of user IDs
            title: Notification title
            content: Notification content
            notification_type: Type of notification
            reference_id: Optional reference ID
            payload: Optional data payload
            
        Returns:
            bool: True if successful for at least one user, False otherwise
        """
        success = False
        for user_id in user_ids:
            if self.send_notification_to_user(user_id, title, content, 
                                             notification_type, reference_id, payload):
                success = True
        return success
        
    def send_notification_to_role(self, role: str, title: str, content: str, 
                                 notification_type: str = 'system',
                                 reference_id: Optional[str] = None,
                                 payload: Optional[Dict[str, Any]] = None) -> bool:
        """
        Send a notification to all users with a specific role.
        
        Args:
            role: Role name (e.g., 'admin', 'staff')
            title: Notification title
            content: Notification content
            notification_type: Type of notification
            reference_id: Optional reference ID
            payload: Optional data payload
            
        Returns:
            bool: True if successful for at least one user, False otherwise
        """
        try:
            # Import here to avoid circular imports
            from django.contrib.auth import get_user_model
            from django.contrib.auth.models import Group
            
            User = get_user_model()
            users = []
            
            # Find users with the specified role
            if role.lower() == 'admin':
                users = User.objects.filter(is_superuser=True)
            elif role.lower() == 'staff':
                users = User.objects.filter(is_staff=True)
            else:
                # Try to find a group with the given name
                try:
                    group = Group.objects.get(name=role)
                    users = User.objects.filter(groups=group)
                except Group.DoesNotExist:
                    logger.warning(f"No group found with name '{role}'")
                    
            if not users:
                logger.warning(f"No users found with role '{role}'")
                return False
                
            # Send notification to each user
            user_ids = [user.id for user in users]
            return self.send_notification_to_multiple_users(
                user_ids, title, content, notification_type, reference_id, payload
            )
            
        except Exception as e:
            logger.error(f"Failed to send notification to role '{role}': {str(e)}")
            return False

# Global instance for easy access
notification_service = NotificationService()

# Convenience functions
def send_notification(user_id, title, content, notification_type='system', reference_id=None, payload=None):
    return notification_service.send_notification_to_user(user_id, title, content, notification_type, reference_id, payload)

def send_notification_to_multiple(user_ids, title, content, notification_type='system', reference_id=None, payload=None):
    return notification_service.send_notification_to_multiple_users(user_ids, title, content, notification_type, reference_id, payload)

def send_notification_to_role(role, title, content, notification_type='system', reference_id=None, payload=None):
    return notification_service.send_notification_to_role(role, title, content, notification_type, reference_id, payload) 