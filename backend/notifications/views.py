import requests
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status
import os
import logging
import json
import datetime

from .services import NotificationService
from .models import Notification

logger = logging.getLogger(__name__)

class NotificationBaseView(APIView):
    """
    Base view for notification endpoints
    """
    permission_classes = [IsAuthenticated]  # Require authentication
    
    def _get_user_id(self, request):
        """
        Get the current user ID or subscriber ID from headers
        """
        subscriber_id = request.headers.get('X-Subscriber-Id')
        
        # If subscriber ID provided in format "user-123", extract the numeric part
        if subscriber_id and subscriber_id.startswith('user-'):
            try:
                return int(subscriber_id.split('-')[1])
            except (IndexError, ValueError):
                pass
        
        # Fallback to authenticated user
        if request.user and request.user.is_authenticated:
            return request.user.id
            
        return None


class NotificationsFeedView(NotificationBaseView):
    """
    View for user notification feed
    """
    def get(self, request):
        logger.info("Notifications feed request received")
        try:
            user_id = self._get_user_id(request)
            
            if not user_id:
                logger.warning("No user ID found in request")
                return Response(
                    {"error": "No user ID found in request"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Check if we should only return unread notifications
            unread_only = request.query_params.get('unread_only', '').lower() in ['true', '1', 'yes']
            logger.info(f"Fetching notifications with unread_only={unread_only}")
            
            # Get notifications for the user
            notifications = NotificationService.get_notifications_for_user(
                user_id=user_id,
                unread_only=unread_only
            )
            
            # Format data for frontend
            formatted_notifications = []
            for notification in notifications:
                formatted_notifications.append({
                    "_id": notification._id,
                    "content": notification.content,
                    "createdAt": notification.created_at.isoformat(),
                    "read": notification.read,
                    "templateId": notification.template_id,
                    "action": notification.action,
                    "payload": notification.payload
                })
            
            logger.info(f"Returning {len(formatted_notifications)} notifications for user {user_id}")
            return Response({"data": formatted_notifications}, status=status.HTTP_200_OK)
                
        except Exception as e:
            logger.error(f"Error in notifications feed: {str(e)}")
            return Response(
                {"error": "Failed to retrieve notifications", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class NotificationsUnseenView(NotificationBaseView):
    """
    View for unseen notifications count
    """
    def get(self, request):
        logger.info("Notifications unseen request received")
        try:
            user_id = self._get_user_id(request)
            
            if not user_id:
                logger.warning("No user ID found in request")
                return Response(
                    {"error": "No user ID found in request"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Get unseen count from database
            count = NotificationService.get_unseen_count(user_id)
            
            logger.info(f"Returning unseen count of {count} for user {user_id}")
            return Response({"data": {"count": count}}, status=status.HTTP_200_OK)
                
        except Exception as e:
            logger.error(f"Error in unseen count: {str(e)}")
            return Response(
                {"error": "Failed to retrieve unseen count", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class NotificationReadView(NotificationBaseView):
    """
    View for marking notifications as read
    """
    def post(self, request, notification_id):
        logger.info(f"Mark notification as read request received for ID: {notification_id}")
        try:
            user_id = self._get_user_id(request)
            
            if not user_id:
                logger.warning("No user ID found in request")
                return Response(
                    {"error": "No user ID found in request"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Mark notification as read in database
            success = NotificationService.mark_as_read(notification_id)
            
            if success:
                logger.info(f"Successfully marked notification {notification_id} as read")
                return Response({"status": "success"}, status=status.HTTP_200_OK)
            else:
                logger.warning(f"Failed to mark notification {notification_id} as read")
                return Response(
                    {"error": "Failed to mark notification as read"},
                    status=status.HTTP_404_NOT_FOUND
                )
                
        except Exception as e:
            logger.error(f"Error marking notification as read: {str(e)}")
            # Still return success to avoid breaking the frontend
            return Response({"status": "success"}, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(NotificationBaseView):
    """
    View for marking all notifications as read for a user
    """
    def post(self, request):
        logger.info("Mark all notifications as read request received")
        try:
            user_id = self._get_user_id(request)
            
            if not user_id:
                logger.warning("No user ID found in request")
                return Response(
                    {"error": "No user ID found in request"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Mark all notifications as read
            count = NotificationService.mark_all_as_read(user_id)
            
            logger.info(f"Marked {count} notifications as read for user {user_id}")
            return Response({"status": "success", "count": count}, status=status.HTTP_200_OK)
                
        except Exception as e:
            logger.error(f"Error marking all notifications as read: {str(e)}")
            # Still return success to avoid breaking the frontend
            return Response({"status": "success"}, status=status.HTTP_200_OK)


class NotificationDeleteView(NotificationBaseView):
    """
    View for deleting a notification
    """
    def delete(self, request, notification_id):
        logger.info(f"Delete notification request received for ID: {notification_id}")
        try:
            user_id = self._get_user_id(request)
            
            if not user_id:
                logger.warning("No user ID found in request")
                return Response(
                    {"error": "No user ID found in request"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Check if the notification exists and belongs to this user
            try:
                notification = Notification.objects.get(id=notification_id)
                if notification.user.id != user_id:
                    logger.warning(f"User {user_id} attempted to delete notification {notification_id} that belongs to user {notification.user.id}")
                    return Response(
                        {"error": "Notification not found or does not belong to you"},
                        status=status.HTTP_404_NOT_FOUND
                    )
            except Notification.DoesNotExist:
                logger.warning(f"Notification {notification_id} not found")
                return Response(
                    {"error": "Notification not found"},
                    status=status.HTTP_404_NOT_FOUND
                )
            
            # Delete the notification
            success = NotificationService.delete_notification(notification_id)
            
            if success:
                logger.info(f"Successfully deleted notification {notification_id}")
                return Response(status=status.HTTP_204_NO_CONTENT)
            else:
                logger.warning(f"Failed to delete notification {notification_id}")
                return Response(
                    {"error": "Failed to delete notification"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
                
        except Exception as e:
            logger.error(f"Error deleting notification: {str(e)}")
            # Return 500 for unexpected errors
            return Response(
                {"error": "An unexpected error occurred", "detail": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            ) 