FROM python:3.12-slim

# Set environment variables
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV DJANGO_SETTINGS_MODULE=core.settings

# Environment variables
ENV DEBUG=False
ENV ALLOWED_HOSTS=localhost,127.0.0.1,backend
ENV CORS_ALLOWED_ORIGINS=http://localhost:3000,http://frontend:3000
ENV STATIC_ROOT=/app/staticfiles

# Set work directory
WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    python3-dev \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Poetry
RUN pip install --no-cache-dir poetry

# Copy only requirements to cache them in docker layer
COPY pyproject.toml poetry.lock* ./

# Configure poetry to not use a virtual environment
RUN poetry config virtualenvs.create false \
    && poetry install --only main --no-interaction --no-ansi

# Install gunicorn
RUN pip install gunicorn

# Copy project
COPY . .

# Create directories with proper permissions
RUN mkdir -p /app/media /app/documents /app/staticfiles && \
    chmod -R 755 /app/media /app/documents /app/staticfiles

# Collect static files
RUN python manage.py collectstatic --noinput || echo "Collectstatic will run at startup"

# Expose port
EXPOSE 8000

# Create an entrypoint script
RUN echo '#!/bin/bash\n\
echo "Running database migrations..."\n\
python manage.py migrate --noinput\n\
echo "Collecting static files..."\n\
python manage.py collectstatic --noinput\n\
echo "Starting Gunicorn..."\n\
exec gunicorn --bind 0.0.0.0:8000 --workers 3 --timeout 120 core.wsgi:application' > /app/entrypoint.sh && \
    chmod +x /app/entrypoint.sh

# Run the application using the entrypoint script
CMD ["/app/entrypoint.sh"]
