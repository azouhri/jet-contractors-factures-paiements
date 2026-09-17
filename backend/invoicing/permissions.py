from rest_framework import permissions
from django.contrib.auth.models import Group
from django.utils.translation import gettext_lazy as _


def is_in_group(user, group_name):
    """Check if user is in a specific group"""
    try:
        return Group.objects.get(name=group_name).user_set.filter(id=user.id).exists()
    except Group.DoesNotExist:
        return False


def _defer_to_object(request, view):
    """
    Shared rule for the workflow view sets: list/retrieve are open to every
    authenticated user, detail actions (validate, approve, post, mark_*...) are
    decided per object in ``has_object_permission`` and the remaining
    collection-level custom actions (stats, by_supplier...) are read-only.
    """
    if not request.user or not request.user.is_authenticated:
        return False
    action = getattr(view, 'action', None)
    if action in ('list', 'retrieve'):
        return True
    if getattr(view, 'detail', False):
        return True  # status-specific rules live in has_object_permission
    return request.method in permissions.SAFE_METHODS


class BaseRolePermission(permissions.BasePermission):
    """Base permission class for role-based permissions"""
    allowed_groups = []
    
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        # Allow admin users to do anything
        if request.user.is_superuser or request.user.is_staff:
            return True

        # Check if user is in any of the allowed groups
        return any(is_in_group(request.user, group) for group in self.allowed_groups)


class IsAdminRole(permissions.BasePermission):
    """Administrators only (Django staff or superuser)."""

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and (u.is_staff or u.is_superuser))


class IsFinanceViewer(BaseRolePermission):
    """Roles allowed to read reporting data (dashboard, ledger): everyone but assistants."""
    allowed_groups = ['accountant', 'manager', 'treasury', 'reader']


class IsManagementViewer(BaseRolePermission):
    """Management dashboard: administrators and managers only."""
    allowed_groups = ['manager']


class IsLedgerViewer(BaseRolePermission):
    """Roles allowed to read the double-entry ledger and accounting exports."""
    allowed_groups = ['accountant', 'manager', 'reader']


class IsAssistant(BaseRolePermission):
    """Permission for assistants"""
    allowed_groups = ['assistant']


class IsAccountant(BaseRolePermission):
    """Permission for accountants"""
    allowed_groups = ['accountant']


class IsManager(BaseRolePermission):
    """Permission for managers"""
    allowed_groups = ['manager']


class IsTreasury(BaseRolePermission):
    """Permission for treasury"""
    allowed_groups = ['treasury']


class IsReader(BaseRolePermission):
    """Permission for readers - can only view/read data"""
    allowed_groups = ['reader']


class InvoicePermission(permissions.BasePermission):
    """Object-level permissions for invoices based on status"""

    def has_permission(self, request, view):
        # Admin has all permissions
        if request.user.is_superuser:
            return True
        # Only assistants create invoices; everything else is decided per object
        if view.action == 'create':
            return is_in_group(request.user, 'assistant')
        return _defer_to_object(request, view)

    def has_object_permission(self, request, view, obj):
        # Admin has all permissions
        if request.user.is_superuser:
            return True
        
        # Read permissions for all authenticated users
        if request.method in permissions.SAFE_METHODS:
            return True
        
        # Status-specific permissions
        if obj.status == 'draft':
            if view.action == 'update' or view.action == 'partial_update' or view.action == 'destroy':
                # Assistants can edit draft invoices
                return is_in_group(request.user, 'assistant')
            elif view.action == 'validate':
                # Accountants can validate draft invoices
                return is_in_group(request.user, 'accountant')
                
        elif obj.status == 'validated':
            if view.action == 'approve':
                # Managers can approve validated invoices
                return is_in_group(request.user, 'manager')
            elif view.action == 'send_back':
                # Accountants and managers can send back validated invoices
                return is_in_group(request.user, 'accountant') or is_in_group(request.user, 'manager')
                
        elif obj.status in ('approved', 'liability_posted', 'paid_partial'):
            if view.action in ('mark_paid_partial', 'mark_paid_full'):
                # Treasury can record payments once the invoice is approved
                return is_in_group(request.user, 'treasury')
            if view.action == 'post' and obj.status == 'approved':
                # Accountants post the liability of approved invoices
                return is_in_group(request.user, 'accountant')

        elif obj.status == 'paid_full':
            if view.action == 'post':
                # Accountants post the payment of fully paid invoices
                return is_in_group(request.user, 'accountant')
        
        # Default to False
        return False


class PaymentBatchPermission(permissions.BasePermission):
    """Object-level permissions for payment batches based on status"""

    def has_permission(self, request, view):
        # Admin has all permissions
        if request.user.is_superuser:
            return True
        # Only treasury creates batches; everything else is decided per object
        if view.action == 'create':
            return is_in_group(request.user, 'treasury')
        return _defer_to_object(request, view)

    def has_object_permission(self, request, view, obj):
        # Admin has all permissions
        if request.user.is_superuser:
            return True
        
        # Read permissions for all authenticated users
        if request.method in permissions.SAFE_METHODS:
            return True
        
        # Status-specific permissions
        if obj.status == 'pending':
            if view.action == 'update' or view.action == 'partial_update' or view.action == 'destroy':
                # Treasury can edit pending batches
                return is_in_group(request.user, 'treasury')
            elif view.action == 'add_invoice':
                # Treasury can add invoices to pending batches
                return is_in_group(request.user, 'treasury')
            elif view.action == 'validate':
                # Accountants validate pending batches (control step, see user guide)
                return is_in_group(request.user, 'accountant') or request.user.has_perm('invoicing.validate_payment')

        elif obj.status == 'validated':
            if view.action == 'send':
                # Treasury sends validated batches to the bank
                return is_in_group(request.user, 'treasury')
                
        elif obj.status == 'sent':
            if view.action == 'post':
                # Accountants can post sent batches
                return is_in_group(request.user, 'accountant')
            elif view.action == 'mark_processing':
                # Treasury can mark sent batches as processing
                return is_in_group(request.user, 'treasury')

        elif obj.status == 'processing':
            if view.action == 'mark_paid':
                # Treasury can mark processing batches as paid
                return is_in_group(request.user, 'treasury')
                
        elif obj.status == 'paid':
            if view.action == 'post':
                # Accountants can post paid batches
                return is_in_group(request.user, 'accountant')
        
        # Default to False
        return False


class AdvancePermission(permissions.BasePermission):
    """
    Custom permission to only allow appropriate users to perform actions on Advance objects.
    """

    def has_permission(self, request, view):
        # Admin has all permissions
        if request.user.is_superuser:
            return True
        # Assistants (or treasury) create advances; everything else is decided per object
        if view.action == 'create':
            return is_in_group(request.user, 'assistant') or is_in_group(request.user, 'treasury')
        return _defer_to_object(request, view)

    def has_object_permission(self, request, view, obj):
        # Admin has all permissions
        if request.user.is_superuser:
            return True
        
        # Read permissions are allowed to any authenticated user
        if request.method in permissions.SAFE_METHODS:
            return request.user.is_authenticated
            
        # Status-specific permissions
        if obj.status == 'draft':
            if view.action == 'update' or view.action == 'partial_update' or view.action == 'destroy':
                # Treasury and assistants can edit draft advances
                return is_in_group(request.user, 'treasury') or is_in_group(request.user, 'assistant')
            elif view.action == 'validate':
                # Accountants can validate draft advances
                return is_in_group(request.user, 'accountant')
                
        elif obj.status == 'validated':
            if view.action == 'approve':
                # Managers can approve validated advances
                return is_in_group(request.user, 'manager')
            elif view.action == 'send_back':
                # Accountants and managers can send back validated advances
                return is_in_group(request.user, 'accountant') or is_in_group(request.user, 'manager')
                
        elif obj.status == 'approved':
            if view.action == 'post':
                # Accountants can post approved advances
                return is_in_group(request.user, 'accountant')
                
        elif obj.status in ['posted', 'applied']:
            if view.action == 'apply_to_invoice' or view.action == 'mark_cleared':
                # Treasury can apply or clear posted/applied advances
                return is_in_group(request.user, 'treasury')
            
        # Default to False
        return False
