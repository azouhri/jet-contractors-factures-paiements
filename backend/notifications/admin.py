from django.contrib import admin
from .models import Notification

@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('user', 'notification_type', 'content', 'created_at', 'read')
    list_filter = ('notification_type', 'read', 'created_at')
    search_fields = ('content', 'user__username', 'user__email')
    date_hierarchy = 'created_at' 