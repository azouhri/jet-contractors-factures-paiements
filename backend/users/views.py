from rest_framework import viewsets, status
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, IsAdminUser, AllowAny, BasePermission
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth.models import Group
from .models import User
from .serializers import UserSerializer, UserCreateSerializer
from datetime import datetime


class IsSelfOrAdmin(BasePermission):
    """Object permission: the user themself or an administrator."""

    def has_object_permission(self, request, view, obj):
        return obj.pk == request.user.pk or request.user.is_staff or request.user.is_superuser


class UserViewSet(viewsets.ModelViewSet):
    # django-guardian creates a technical 'AnonymousUser' row; never expose it
    queryset = User.objects.exclude(email='AnonymousUser').order_by('id')
    serializer_class = UserSerializer

    def get_serializer_class(self):
        if self.action == 'create':
            return UserCreateSerializer
        return UserSerializer

    def get_permissions(self):
        # Accounts are created by administrators only (no self-registration)
        if self.action in ['create', 'destroy', 'activate', 'deactivate', 'groups']:
            permission_classes = [IsAdminUser]
        elif self.action in ['update', 'partial_update', 'retrieve']:
            permission_classes = [IsAuthenticated, IsSelfOrAdmin]
        else:
            # list and any other collection action: administrators only
            permission_classes = [IsAdminUser]
        return [permission() for permission in permission_classes]

    def perform_update(self, serializer):
        user = self.request.user
        if user.is_staff or user.is_superuser:
            serializer.save()
            return
        # A regular user may only change their own display name
        instance = serializer.instance
        serializer.save(email=instance.email, is_active=instance.is_active, is_staff=instance.is_staff)

    @action(detail=True, methods=['patch'])
    def activate(self, request, pk=None):
        user = self.get_object()
        user.is_active = True
        user.save()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['patch'])
    def deactivate(self, request, pk=None):
        user = self.get_object()
        user.is_active = False
        user.save()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['patch'])
    def groups(self, request, pk=None):
        """Update user's group assignments"""
        # Make sure only admins can update groups
        self.check_permissions(request)
        if not request.user.is_staff and not request.user.is_superuser:
            return Response(
                {"detail": "You do not have permission to perform this action."},
                status=status.HTTP_403_FORBIDDEN
            )
            
        user = self.get_object()
        groups_data = request.data.get('groups', [])
        
        # Remove all existing groups
        user.groups.clear()
        
        # Add the selected groups
        for group_name in groups_data:
            try:
                group = Group.objects.get(name=group_name)
                user.groups.add(group)
            except Group.DoesNotExist:
                pass  # Skip non-existent groups
        
        # Return the updated user data
        serializer = self.get_serializer(user)
        return Response(serializer.data)


class CookieTokenObtainPairView(TokenObtainPairView):
    """
    Custom token view that sets JWT tokens in HttpOnly cookies
    """
    def finalize_response(self, request, response, *args, **kwargs):
        if response.status_code == 200 and 'access' in response.data and 'refresh' in response.data:
            # Get tokens from response data
            access_token = response.data['access']
            refresh_token = response.data['refresh']
            
            # Set tokens in cookies
            response.set_cookie(
                'access_token',
                access_token,
                max_age=24*60*60,  # 24 hours
                httponly=True,
                samesite='Lax',
                secure=False  # Set to False during development, True in production
            )
            response.set_cookie(
                'refresh_token',
                refresh_token,
                max_age=30*24*60*60,  # 30 days
                httponly=True,
                samesite='Lax',
                secure=False  # Set to False during development, True in production
            )
            
            # Add a non-HttpOnly cookie for the frontend to check authentication status
            response.set_cookie(
                'authenticated',
                'true',
                max_age=24*60*60,  # 24 hours
                httponly=False,  # Accessible to JavaScript
                samesite='Lax',
                secure=False  # Set to False during development, True in production
            )
        
        return super().finalize_response(request, response, *args, **kwargs)


class CookieTokenRefreshView(TokenRefreshView):
    """
    Custom token refresh view that uses HttpOnly cookies
    """
    def extract_refresh_token(self, request):
        # Try to get refresh token from cookie first, then from request body
        refresh_token = request.COOKIES.get('refresh_token')
        if not refresh_token and hasattr(request, 'data') and 'refresh' in request.data:
            refresh_token = request.data.get('refresh')
        return refresh_token
    
    def post(self, request, *args, **kwargs):
        refresh_token = self.extract_refresh_token(request)
        
        if not refresh_token:
            return Response(
                {"detail": "Refresh token not found in cookies or request body."},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Add refresh token to request data
        if not hasattr(request, '_mutable'):
            request.data._mutable = True
        else:
            request._mutable = True
        request.data['refresh'] = refresh_token
        if not hasattr(request, '_mutable'):
            request.data._mutable = False
        else:
            request._mutable = False
        
        response = super().post(request, *args, **kwargs)
        
        if response.status_code == 200 and 'access' in response.data:
            access_token = response.data['access']
            
            # Set new access token in cookie
            response.set_cookie(
                'access_token',
                access_token,
                max_age=24*60*60,  # 24 hours
                httponly=True,
                samesite='Lax',
                secure=False  # Set to False during development, True in production
            )
            
            # Update the authentication status cookie
            response.set_cookie(
                'authenticated',
                'true',
                max_age=24*60*60,  # 24 hours
                httponly=False,
                samesite='Lax',
                secure=False  # Set to False during development, True in production
            )
        
        return response


class CookieTokenLogoutView(TokenRefreshView):
    """
    Custom view to log out by clearing token cookies
    """
    permission_classes = [AllowAny]
    
    def post(self, request, *args, **kwargs):
        # Get the refresh token from cookie if it exists
        refresh_token = request.COOKIES.get('refresh_token')
        
        # Blacklist the token if it exists
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception as e:
                # Token might be invalid - continue with logout anyway
                print(f"Error blacklisting token: {str(e)}")
        
        response = Response({"detail": "Successfully logged out."}, status=status.HTTP_200_OK)
        
        # Always delete all authentication cookies, even if token was missing or invalid
        response.delete_cookie('access_token', path='/')
        response.delete_cookie('refresh_token', path='/')
        response.delete_cookie('authenticated', path='/')
        
        # Add debugging headers
        response['X-Logout-Status'] = 'complete'
        
        return response


# Debug endpoint to check authentication
@api_view(['GET'])
@permission_classes([AllowAny])
def auth_debug(request):
    """Endpoint for debugging authentication issues (development only)"""
    from django.conf import settings as dj_settings
    if not dj_settings.DEBUG:
        return Response({'detail': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)
    cookies = {k: v for k, v in request.COOKIES.items()}
    user_data = None
    
    if request.user.is_authenticated:
        user_data = {
            'id': request.user.id,
            'email': request.user.email,
            'name': getattr(request.user, 'name', None),
            'is_active': request.user.is_active,
            'is_staff': request.user.is_staff,
        }
    
    headers = {}
    for key, value in request.headers.items():
        # Include only relevant headers, but mask actual token values for security
        if key.lower().startswith('authorization'):
            headers[key] = 'Bearer xxxx' if 'bearer' in value.lower() else 'Present but masked'
        elif key.lower() in ['cookie', 'host', 'origin', 'referer', 'user-agent']:
            headers[key] = value
    
    data = {
        'authenticated': request.user.is_authenticated,
        'user': user_data,
        'cookies': cookies,
        'headers': headers,
        'auth_methods': [auth.__class__.__name__ for auth in request.successful_authenticator] if hasattr(request, 'successful_authenticator') and request.successful_authenticator else ['None'],
        'timestamp': datetime.now().isoformat(),
    }
    
    return Response(data)


# Debug logout endpoint
@api_view(['POST'])
@permission_classes([AllowAny])
def debug_logout(request):
    """Debug endpoint for logout testing"""
    
    # Collect details before logout is performed
    pre_logout = {
        'authenticated': request.user.is_authenticated,
        'user_id': request.user.id if request.user.is_authenticated else None,
        'cookies_present': list(request.COOKIES.keys()),
    }
    
    # Create response
    response = Response({
        "detail": "Debug logout successful",
        "pre_logout_state": pre_logout,
    }, status=status.HTTP_200_OK)
    
    # Delete all authentication cookies with various domain/path combinations to ensure cleanup
    cookie_names = ['access_token', 'refresh_token', 'authenticated']
    
    for cookie_name in cookie_names:
        # Try various combinations to handle different configurations
        response.delete_cookie(cookie_name, path='/')
        response.delete_cookie(cookie_name, domain=None, path='/')
        
        # Also set expired cookies directly
        response.set_cookie(
            cookie_name,
            '',
            max_age=0,
            expires='Thu, 01-Jan-1970 00:00:00 GMT',
            path='/',
            httponly=True,
            samesite='Lax',
        )
    
    return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_all_roles(request):
    """Get all available roles/groups"""
    # Only admin users can see all roles
    if not request.user.is_staff and not request.user.is_superuser:
        return Response(
            {"detail": "You do not have permission to perform this action."},
            status=status.HTTP_403_FORBIDDEN
        )
        
    groups = Group.objects.all().values_list('name', flat=True)
    return Response(list(groups))
