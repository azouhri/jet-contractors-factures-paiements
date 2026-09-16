from django.urls import path, include
from rest_framework.routers import DefaultRouter
from api.views import health
from users.views import UserViewSet, CookieTokenObtainPairView, CookieTokenRefreshView, CookieTokenLogoutView, auth_debug, debug_logout, get_all_roles

router = DefaultRouter()
router.register(r'users', UserViewSet)

urlpatterns = [
    path('health/', health, name='api-health'),
    path('', include(router.urls)),
    path('auth/', include('djoser.urls')),
    path('auth/jwt/create/', CookieTokenObtainPairView.as_view(), name='jwt-create'),
    path('auth/jwt/refresh/', CookieTokenRefreshView.as_view(), name='jwt-refresh'),
    path('auth/jwt/logout/', CookieTokenLogoutView.as_view(), name='jwt-logout'),
    path('auth/jwt/verify/', include('djoser.urls.jwt')),
    path('roles/', get_all_roles, name='roles-list'),
]
