from django.urls import path
from .views import (
    NotificationsFeedView, 
    NotificationsUnseenView, 
    NotificationReadView,
    NotificationMarkAllReadView,
    NotificationDeleteView
)

urlpatterns = [
    path('feed', NotificationsFeedView.as_view(), name='notifications-feed'),
    path('unseen', NotificationsUnseenView.as_view(), name='notifications-unseen'),
    path('mark-all-read', NotificationMarkAllReadView.as_view(), name='notifications-mark-all-read'),
    path('<str:notification_id>/read', NotificationReadView.as_view(), name='notification-read'),
    path('<str:notification_id>', NotificationDeleteView.as_view(), name='notification-delete'),
] 