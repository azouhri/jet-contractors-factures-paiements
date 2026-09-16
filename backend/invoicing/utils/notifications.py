from typing import Dict, Any, List, Optional
from core.notifications import send_notification, send_notification_to_role
from ..models import Invoice
import logging
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from notifications.services import NotificationService

User = get_user_model()
logger = logging.getLogger(__name__)

# French labels used in notification texts (the UI is French-first)
STATUS_LABELS_FR = {
    'draft': 'Brouillon', 'validated': 'Validée', 'approved': 'Approuvée',
    'liability_posted': 'Dette comptabilisée', 'paid_partial': 'Partiellement payée',
    'paid_full': 'Entièrement payée', 'payment_posted': 'Paiement comptabilisé',
    'pending': 'En attente', 'sent': 'Envoyé à la banque', 'processing': 'En traitement',
    'paid': 'Payé', 'posted': 'Comptabilisé', 'applied': 'Appliquée', 'cleared': 'Soldée',
}


def status_label(code):
    """French label of a workflow status code (falls back to the code itself)."""
    return STATUS_LABELS_FR.get(code, code)


def send_invoice_status_notification(invoice: Invoice, previous_status: str, username: Optional[str] = None):
    """
    Send a notification when an invoice status changes.
    
    Args:
        invoice: The invoice that changed status
        previous_status: The previous status of the invoice
        username: Username of the person who triggered the change
    """
    # Skip if status hasn't actually changed
    if previous_status == invoice.status:
        return
        
    # Basic payload for the notification
    payload = {
        "invoice_id": str(invoice.id),
        "invoice_number": invoice.invoice_number,
        "supplier_name": invoice.code_tiers,
        "previous_status": previous_status,
        "current_status": invoice.status,
        "amount": float(invoice.total_ttc),
        "currency": str(invoice.currency.code),
        "invoice_date": invoice.invoice_date.strftime("%Y-%m-%d"),
        "action": "updated"
    }
    
    # Prepare a human-friendly message
    if username:
        content = f"Facture {invoice.invoice_number} : statut « {status_label(invoice.status)} » (par {username})"
    else:
        content = f"Facture {invoice.invoice_number} : statut « {status_label(invoice.status)} »"
    
    # Determine specific event name based on status change
    if previous_status == 'draft' and invoice.status == 'validated':
        event_name = 'invoice-validated'
    elif previous_status == 'validated' and invoice.status == 'approved':
        event_name = 'invoice-approved'
    elif previous_status == 'approved' and invoice.status == 'liability_posted':
        event_name = 'invoice-liability-posted'
    elif invoice.status in ['paid_partial', 'paid_full']:
        event_name = 'invoice-payment-recorded'
    elif invoice.status == 'payment_posted':
        event_name = 'invoice-payment-posted'
    else:
        event_name = 'invoice-status-changed'
    
    # Send notifications to roles only
    # Individual user notifications will be handled by the signal
    roles_to_notify = ['assistant', 'accountant', 'manager', 'treasury']
    for role in roles_to_notify:
        send_notification_to_role(
            role,               # Role
            event_name,         # Title (event name)
            content,            # Content message
            notification_type='invoice',
            reference_id=str(invoice.id),
            payload=payload
        ) 

def send_payment_role_notification(payment, created_by=None, roles_to_notify=None):
    """
    Send notification to roles about payment
    
    Args:
        payment: The payment record object
        created_by: The user who created the payment
        roles_to_notify: Optional list of roles to notify
        
    Returns:
        None
    """
    if not roles_to_notify:
        roles_to_notify = ['assistant', 'accountant', 'manager', 'treasury']
    
    try:
        # Get invoice information if available
        invoice_number = payment.invoice.invoice_number if payment.invoice else None
        invoice_id = str(payment.invoice.id) if payment.invoice else None
        
        # Prepare payment amount with currency if available
        payment_amount = f"{payment.amount} {payment.invoice.currency.code}" if payment.invoice and payment.invoice.currency else str(payment.amount)
        
        # Prepare payload for notification
        payload = {
            'payment_id': str(payment.id),
            'payment_amount': payment_amount,
            'payment_date': payment.payment_date.isoformat() if payment.payment_date else None,
            'invoice_id': invoice_id,
            'invoice_number': invoice_number
        }
        
        # Add created_by to payload if available
        username = None
        if created_by:
            username = created_by.get_username()
            payload['created_by'] = username
        
        # Always "received" action for payments
        action = "received"
        
        # Notify based on roles
        for role in roles_to_notify:
            try:
                # Get the group for this role
                group = Group.objects.filter(name=role).first()
                if not group:
                    logger.warning(f"Could not find group for role: {role}")
                    continue
                    
                # Notify all users with this role
                users = User.objects.filter(groups=group)
                for user in users:
                    # Skip if this is the user who created the payment
                    if created_by and user.id == created_by.id:
                        continue
                        
                    NotificationService.create_payment_notification(
                        user_id=user.id,
                        payment_amount=payment_amount,
                        payment_id=str(payment.id),
                        invoice_id=invoice_id,
                        invoice_number=invoice_number,
                        action=action,
                        username=username
                    )
                
                logger.info(f"Sent payment received notifications to {role} role for payment {payment.id}")
                
            except Exception as e:
                logger.error(f"Error notifying {role} role about payment: {str(e)}")
    
    except Exception as e:
        logger.error(f"Error in send_payment_role_notification: {str(e)}") 