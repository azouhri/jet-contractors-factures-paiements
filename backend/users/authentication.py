from rest_framework_simplejwt.authentication import JWTAuthentication

class CookieJWTAuthentication(JWTAuthentication):
    """
    Custom JWT Authentication that checks for tokens in cookies
    """
    def get_header(self, request):
        # Try getting the token from the cookie first
        if 'access_token' in request.COOKIES:
            return b'Bearer ' + request.COOKIES.get('access_token').encode('utf-8')
        
        # Fall back to the standard header-based approach
        return super().get_header(request) 