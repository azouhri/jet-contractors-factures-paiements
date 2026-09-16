from django.db import connection
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(['GET'])
@permission_classes([AllowAny])
def health(request):
    """
    Liveness/readiness probe used by Docker health checks and nginx.
    Returns 200 when the app runs and the database answers, 503 otherwise.
    No authentication, no logging noise.
    """
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
        return Response({'status': 'ok', 'database': 'ok'})
    except Exception as exc:  # pragma: no cover - only on infrastructure failure
        return Response({'status': 'error', 'database': str(exc)}, status=503)
