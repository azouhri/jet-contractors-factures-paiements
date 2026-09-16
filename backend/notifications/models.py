from django.db import models
from django.contrib.auth import get_user_model

User = get_user_model()

class Notification(models.Model):
    NOTIFICATION_TYPES = (
        ('invoice', 'Invoice'),
        ('payment', 'Payment'),
        ('system', 'System'),
    )
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications')
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    read = models.BooleanField(default=False)
    notification_type = models.CharField(max_length=20, choices=NOTIFICATION_TYPES, default='system')
    # Record what action triggered this notification (e.g. created, updated)
    action = models.CharField(max_length=20, blank=True, default='')
    reference_id = models.CharField(max_length=255, blank=True, null=True)  # Optional ID for linking to objects
    payload = models.JSONField(default=dict, blank=True)
    
    class Meta:
        ordering = ['-created_at']
        
    @property
    def _id(self):
        """
        Return id as string to match expected  format in frontend
        """
        return str(self.id)
        
    @property
    def template_id(self):
        """
        Return notification_type to match expected  format in frontend
        """
        return self.notification_type 