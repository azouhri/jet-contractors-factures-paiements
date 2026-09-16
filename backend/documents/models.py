import uuid
from django.db import models
from django.utils.translation import gettext_lazy as _
from django.conf import settings


class Document(models.Model):
    """Document model for storing uploaded files with metadata"""
    DOCUMENT_TYPE_CHOICES = (
        ('invoice', _('Invoice')),
        ('contract', _('Contract')),
        ('report', _('Report')),
        ('letter', _('Letter')),
        ('payment_order', _('Payment Order')),
        ('other', _('Other')),
    )
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(_('Title'), max_length=255)
    description = models.TextField(_('Description'), blank=True, null=True)
    document_type = models.CharField(_('Document Type'), max_length=20, choices=DOCUMENT_TYPE_CHOICES)
    file = models.FileField(_('File'), upload_to='documents/')
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, 
                                   verbose_name=_('Uploaded By'))
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('Document')
        verbose_name_plural = _('Documents')
        ordering = ['-created_at']
    
    def __str__(self):
        return self.title
