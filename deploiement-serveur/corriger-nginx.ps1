# Corrige nginx pour qu'il retrouve le backend et le frontend apres leur recreation (erreurs 502).
Set-Location C:\JetControl
$f = "C:\JetControl\nginx\default.conf"
$conf = @'
# Pas de bloc upstream : nginx garderait l'adresse IP lue au demarrage et renverrait
# des erreurs 502 apres la recreation du backend ou du frontend (nouvelle IP).
# Avec le DNS de Docker (127.0.0.11) et une variable, le nom est relu toutes les 10 s.

# HTTP server - redirects to HTTPS (optional, can be enabled later)
# Uncomment the following block when SSL certificates are configured
# server {
#     listen 80;
#     server_name YOUR_DOMAIN.com www.YOUR_DOMAIN.com;
#     return 301 https://$server_name$request_uri;
# }

# Main server block
server {
    listen 80;
    server_name _;

    resolver 127.0.0.11 valid=10s ipv6=off;
    set $backend_up backend:8000;
    set $frontend_up frontend:3000;
    
    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    
    # Frontend
    location / {
        proxy_pass http://$frontend_up;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }

    # Backend API
    location /api/ {
        proxy_pass http://$backend_up;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
        client_max_body_size 100M;
    }

    # Django Admin
    location /admin/ {
        proxy_pass http://$backend_up;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Django Static files
    location /static/ {
        proxy_pass http://$backend_up;
        proxy_set_header Host $host;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # Media files (uploads)
    location /media/ {
        proxy_pass http://$backend_up;
        proxy_set_header Host $host;
        client_max_body_size 100M;
    }

    # WebSocket support for notifications
    location /ws/ {
        proxy_pass http://$backend_up;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }

    # Health check endpoint
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }
}

# HTTPS server block (uncomment and configure when SSL certificates are ready)
# server {
#     listen 443 ssl http2;
#     server_name YOUR_DOMAIN.com www.YOUR_DOMAIN.com;
#
#     # SSL certificate paths
#     ssl_certificate /etc/nginx/ssl/cert.pem;
#     ssl_certificate_key /etc/nginx/ssl/key.pem;
#
#     # SSL configuration
#     ssl_protocols TLSv1.2 TLSv1.3;
#     ssl_ciphers HIGH:!aNULL:!MD5;
#     ssl_prefer_server_ciphers on;
#
#     # Security headers
#     add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
#     add_header X-Frame-Options "SAMEORIGIN" always;
#     add_header X-Content-Type-Options "nosniff" always;
#     add_header X-XSS-Protection "1; mode=block" always;
#
#     # Same location blocks as above
#     location / {
#         proxy_pass http://$frontend_up;
#         # ... rest of proxy configuration
#     }
#     
#     # ... other location blocks
# }
'@

Write-Host "`n=== 1. Nouvelle configuration nginx ===" -ForegroundColor Cyan
Copy-Item $f "$f.avant-2026-09-17" -Force
[IO.File]::WriteAllText($f, $conf.Replace("`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))

Write-Host "`n=== 2. Verification avant application ===" -ForegroundColor Cyan
docker run --rm -v "C:\JetControl\nginx\nginx.conf:/etc/nginx/nginx.conf:ro" -v "C:\JetControl\nginx\default.conf:/etc/nginx/conf.d/default.conf:ro" nginx:alpine nginx -t 2>&1 | Select-String "syntax|test|emerg"
if ($LASTEXITCODE -ne 0) {
    Copy-Item "$f.avant-2026-09-17" $f -Force
    Write-Host "[ERREUR] configuration refusee : ancienne version remise, rien n'a change" -ForegroundColor Red
    exit 1
}

Write-Host "`n=== 3. Application ===" -ForegroundColor Cyan
docker restart nginx
Start-Sleep -Seconds 10
curl.exe -s -o NUL -w "   API     : HTTP %{http_code}`n" http://localhost/api/health/
curl.exe -s -o NUL -w "   Accueil : HTTP %{http_code}`n" http://localhost/login

Write-Host "`n=== 4. Test : recreation du backend (environ 1 minute) ===" -ForegroundColor Cyan
docker compose up -d --force-recreate backend
Start-Sleep -Seconds 60
curl.exe -s -o NUL -w "   API apres recreation : HTTP %{http_code}`n" http://localhost/api/health/
docker ps --format "table {{.Names}}\t{{.Status}}"
