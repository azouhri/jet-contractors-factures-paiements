# JetControl Deployment Guide for Windows Server

Complete guide for deploying JetControl application with production-ready configuration including nginx reverse proxy, SSL/HTTPS support, and automated deployment scripts.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Production Changes Overview](#production-changes-overview)
3. [Deployment Package Structure](#deployment-package-structure)
4. [Configuration Steps](#configuration-steps)
5. [Deployment Methods](#deployment-methods)
6. [Helper Scripts Reference](#helper-scripts-reference)
7. [SSL/HTTPS Configuration](#sslhttps-configuration)
8. [Post-Deployment](#post-deployment)
9. [Management Commands](#management-commands)
10. [Troubleshooting](#troubleshooting)
11. [Backup and Restore](#backup-and-restore)

---

## Prerequisites

### System Requirements

- **Operating System**: Windows Server 2019+ or Windows 10/11 Pro
- **RAM**: 8GB minimum (16GB recommended)
- **Disk Space**: 50GB minimum free space
- **CPU**: 4+ cores recommended
- **Virtualization**: Must be enabled in BIOS

### Required Software

#### 1. Docker Desktop for Windows

**Download**: https://www.docker.com/products/docker-desktop/

**Installation Steps**:
1. Download Docker Desktop installer
2. Run installer as Administrator
3. Follow installation wizard
4. Enable WSL2 backend (recommended)
5. Restart computer when prompted
6. Verify installation:
   ```cmd
   docker --version
   docker-compose --version
   ```

**Note**: Docker Compose is included with Docker Desktop.

#### 2. Enable Windows Features

Ensure these Windows features are enabled (Docker installer usually handles this):
- Windows Subsystem for Linux (WSL2)
- Virtual Machine Platform
- Hyper-V (for Windows Pro/Enterprise)

---

## Production Changes Overview

The application has been enhanced with production-ready configurations:

### Security Enhancements
- ✅ Secure SECRET_KEY generated
- ✅ Strong database and PgAdmin passwords
- ✅ DEBUG=False in production
- ✅ Proper CORS and ALLOWED_HOSTS configuration

### Performance Optimizations
- ✅ Frontend production build (optimized bundles)
- ✅ Static files collection and caching
- ✅ Nginx reverse proxy with gzip compression
- ✅ Health checks for all services

### Infrastructure
- ✅ Nginx reverse proxy for SSL termination and routing
- ✅ Service health checks and dependencies
- ✅ Dedicated Docker network
- ✅ Automated deployment scripts

### Documentation
- ✅ Comprehensive deployment guides
- ✅ Step-by-step checklists
- ✅ Quick reference cards
- ✅ Helper scripts for common tasks

---

## Deployment Package Structure

```
deployment-package/
├── .env                        # Configuration (MUST EDIT)
├── docker-compose.yml          # Service orchestration
├── nginx/                      # Web server configuration
│   ├── nginx.conf             # Main nginx config
│   └── default.conf           # Site configuration
├── jetcontrol-backend.tar     # Backend Docker image
├── jetcontrol-frontend.tar    # Frontend Docker image
│
├── Scripts (Helper Tools):
├── load-images.bat            # Load Docker images
├── start-services.bat         # Start all services
├── stop-services.bat          # Stop all services
├── view-logs.bat              # View real-time logs
├── check-status.bat           # Check service health
├── backup-database.bat        # Backup database
│
├── Documentation:
├── README.md                  # Quick start guide
├── PRODUCTION_GUIDE.md        # Detailed deployment guide
├── DEPLOYMENT_CHECKLIST.md    # Step-by-step checklist
└── QUICK_REFERENCE.md         # Command reference

# Created during deployment:
├── media/                     # Uploaded files
├── documents/                 # Generated documents
├── backups/                   # Database backups (created by script)
└── ssl/                       # SSL certificates (optional)
```

---

## Configuration Steps

### Step 1: Edit Environment Variables

Open `deployment-package/.env` in a text editor and update these critical values:

#### 1.1 Database Security
```bash
# Change this to a strong password
DB_PASSWORD=YOUR_SECURE_DATABASE_PASSWORD_HERE
```

#### 1.2 PgAdmin Access
```bash
PGADMIN_EMAIL=your-email@example.com
PGADMIN_PASSWORD=YOUR_SECURE_PGADMIN_PASSWORD_HERE
```

#### 1.3 Server Configuration
```bash
# Add your actual server IP or domain name
ALLOWED_HOSTS=localhost,127.0.0.1,backend,192.168.1.100
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://192.168.1.100:3000
```

**Replace**: `192.168.1.100` with your actual server IP address.

#### 1.4 Email Configuration (Optional)
```bash
EMAIL_PASSWORD=YOUR_GMAIL_APP_PASSWORD_HERE
EMAIL_RECEPIENT=recipient@example.com
```

**Gmail App Password Setup**:
1. Go to: https://myaccount.google.com/security
2. Enable 2-Step Verification
3. Go to App Passwords
4. Generate password for "Mail" application
5. Copy the 16-character code (no spaces)
6. Paste as `EMAIL_PASSWORD` value

#### 1.5 HYPERSOFT Integration (if applicable)
```bash
IMPORT_ROOT=C:/HYPERSOFT/IMPORT
EXPORT_ROOT=C:/HYPERSOFT/EXPORTS
```

Create these directories:
```cmd
mkdir C:\HYPERSOFT\IMPORT
mkdir C:\HYPERSOFT\EXPORTS
```

### Step 2: Verify Configuration

**Important values that are already set** (do NOT change unless necessary):
- `SECRET_KEY`: Already securely generated
- `DEBUG=False`: Already set for production
- `DB_HOST=db`: Correct for Docker networking

---

## Deployment Methods

### Method 1: Using Helper Scripts (Recommended)

This is the easiest method using the provided Windows batch scripts.

#### Step 1: Load Docker Images
```cmd
cd C:\path\to\deployment-package
load-images.bat
```

**What it does**:
- Checks if Docker is running
- Verifies image files exist
- Loads backend and frontend Docker images
- Shows loaded images

**Duration**: 3-5 minutes depending on system

#### Step 2: Start Services
```cmd
start-services.bat
```

**What it does**:
- Validates .env file exists
- Starts all Docker services
- Waits for services to become healthy
- Displays access URLs

**Duration**: 2-3 minutes for first startup

#### Step 3: Verify Deployment
```cmd
check-status.bat
```

All services should show "healthy" status.

### Method 2: Manual Deployment

If you prefer manual control:

#### Step 1: Load Images
```cmd
cd C:\path\to\deployment-package
docker load -i jetcontrol-backend.tar
docker load -i jetcontrol-frontend.tar
```

#### Step 2: Verify Images
```cmd
docker images | findstr jetcontrol
```

You should see:
- `jetcontrol-backend:latest`
- `jetcontrol-frontend:latest`

#### Step 3: Start Services
```cmd
docker-compose up -d
```

#### Step 4: Monitor Startup
```cmd
docker-compose logs -f
```

Press `Ctrl+C` to exit log viewing.

#### Step 5: Check Status
```cmd
docker-compose ps
```

All services should show "Up" and "(healthy)" status.

---

## Helper Scripts Reference

### 1. load-images.bat

**Purpose**: Load Docker images from tar files into Docker.

**When to use**:
- Initial deployment
- After receiving updated Docker images
- When setting up on a new server

**What it does**:
- Validates Docker is running
- Checks image files exist
- Loads both backend and frontend images
- Verifies images loaded successfully

**Usage**:
```cmd
load-images.bat
```

**Output**:
- Success messages for each image
- List of loaded images
- Next steps instructions

---

### 2. start-services.bat

**Purpose**: Start all JetControl services.

**When to use**:
- Initial deployment
- After stopping services
- After server reboot
- After configuration changes

**What it does**:
- Validates Docker is running
- Checks .env file exists
- Starts all services (db, backend, frontend, nginx, pgadmin)
- Waits for services to become healthy
- Displays access URLs

**Usage**:
```cmd
start-services.bat
```

**Output**:
- Service startup progress
- Service status table
- Access URLs for all services

**Note**: First startup takes 2-3 minutes as services initialize.

---

### 3. stop-services.bat

**Purpose**: Gracefully stop all JetControl services.

**When to use**:
- Performing maintenance
- Before system shutdown
- Before configuration changes
- When troubleshooting issues

**What it does**:
- Stops all Docker containers
- Removes containers (data is preserved in volumes)
- Networks are cleaned up

**Usage**:
```cmd
stop-services.bat
```

**Important**: This does NOT delete:
- Database data (stored in `pgdata` volume)
- Uploaded files (stored in `media/` folder)
- Generated documents (stored in `documents/` folder)

---

### 4. view-logs.bat

**Purpose**: View real-time logs from all services.

**When to use**:
- Troubleshooting errors
- Monitoring application behavior
- Debugging issues
- Checking startup progress

**What it does**:
- Opens real-time log stream from all services
- Shows color-coded logs by service
- Updates continuously

**Usage**:
```cmd
view-logs.bat
```

**To exit**: Press `Ctrl+C`

**View specific service logs**:
```cmd
docker-compose logs -f backend
docker-compose logs -f frontend
docker-compose logs -f nginx
docker-compose logs -f db
```

---

### 5. check-status.bat

**Purpose**: Check health status of all services.

**When to use**:
- After starting services
- Troubleshooting connectivity issues
- Verifying deployment
- Regular health monitoring

**What it does**:
- Shows running containers
- Displays health status of each service
- Shows uptime and port mappings

**Usage**:
```cmd
check-status.bat
```

**Expected output**:
```
backend: healthy
frontend: healthy
postgres-db: healthy
nginx: healthy
```

**Unhealthy services**: Check logs with `view-logs.bat`

---

### 6. backup-database.bat

**Purpose**: Create a database backup with timestamp.

**When to use**:
- Daily backup routine (recommended)
- Before updates or changes
- Before database migrations
- As part of disaster recovery plan

**What it does**:
- Creates `backups/` directory if not exists
- Generates timestamped backup filename
- Exports database using pg_dump
- Removes backups older than 30 days

**Usage**:
```cmd
backup-database.bat
```

**Output**: Creates file like `backups/jetcontrol_backup_20260124_1430.sql`

**Restore backup**:
```cmd
docker exec -i postgres-db pg_restore -U postgres -d postgres -c < backups/jetcontrol_backup_20260124_1430.sql
```

**Automate backups**: Use Windows Task Scheduler to run this script daily.

---

## SSL/HTTPS Configuration

### Overview

The application includes nginx reverse proxy with SSL/HTTPS support **ready to enable**. SSL configuration is commented out in the nginx config and can be activated when certificates are obtained.

### Is Windows Setup Required?

**No additional Windows setup is required** for SSL. Everything is handled within Docker containers. However, you need to:
1. Obtain SSL certificates
2. Place them in the correct location
3. Enable SSL configuration in nginx

### SSL Configuration Methods

#### Method 1: Let's Encrypt (Free SSL - Recommended)

**For Windows Server**:

1. **Install Certbot** (Let's Encrypt client for Windows):
   - Download: https://certbot.eff.org/instructions?ws=other&os=windows
   - Or use: `choco install certbot` (if Chocolatey installed)

2. **Stop nginx temporarily** (to free port 80):
   ```cmd
   docker-compose stop nginx
   ```

3. **Generate certificates**:
   ```cmd
   certbot certonly --standalone -d yourdomain.com -d www.yourdomain.com
   ```

   Follow the prompts to provide:
   - Email address
   - Accept terms of service
   - Domain verification

4. **Copy certificates to deployment folder**:
   ```cmd
   mkdir deployment-package\ssl
   copy C:\Certbot\live\yourdomain.com\fullchain.pem deployment-package\ssl\cert.pem
   copy C:\Certbot\live\yourdomain.com\privkey.pem deployment-package\ssl\key.pem
   ```

5. **Enable SSL in nginx configuration**:
   
   Edit `deployment-package/nginx/default.conf`:
   
   **Uncomment these sections**:
   - HTTP to HTTPS redirect block (lines 13-17)
   - HTTPS server block (lines 100-130)
   
   **Update domain name**:
   ```nginx
   server_name yourdomain.com www.yourdomain.com;
   ```

6. **Update docker-compose.yml**:
   
   Edit `deployment-package/docker-compose.yml`:
   
   Uncomment the SSL volume in nginx service:
   ```yaml
   - ./ssl:/etc/nginx/ssl:ro
   ```

7. **Restart nginx**:
   ```cmd
   docker-compose restart nginx
   ```

8. **Test SSL**:
   - Visit: https://yourdomain.com
   - Check for padlock icon in browser
   - Test with: https://www.ssllabs.com/ssltest/

9. **Setup Auto-Renewal**:
   
   Certbot certificates expire every 90 days. Set up automatic renewal:
   
   Create `renew-ssl.bat`:
   ```batch
   @echo off
   certbot renew --quiet
   copy C:\Certbot\live\yourdomain.com\fullchain.pem C:\path\to\deployment-package\ssl\cert.pem
   copy C:\Certbot\live\yourdomain.com\privkey.pem C:\path\to\deployment-package\ssl\key.pem
   docker-compose -f C:\path\to\deployment-package\docker-compose.yml restart nginx
   ```
   
   Schedule in Windows Task Scheduler:
   - Run monthly
   - Run as Administrator
   - Run whether user is logged on or not

#### Method 2: Commercial SSL Certificate

If you purchase an SSL certificate from a provider (GoDaddy, Namecheap, etc.):

1. **Purchase certificate** from your provider

2. **Generate CSR** (Certificate Signing Request):
   ```cmd
   openssl req -new -newkey rsa:2048 -nodes -keyout yourdomain.key -out yourdomain.csr
   ```

3. **Submit CSR** to certificate provider

4. **Download certificate files** from provider:
   - Certificate file (`.crt` or `.pem`)
   - Private key (`.key`)
   - Certificate chain/bundle (if provided)

5. **Copy to deployment folder**:
   ```cmd
   mkdir deployment-package\ssl
   copy yourdomain.crt deployment-package\ssl\cert.pem
   copy yourdomain.key deployment-package\ssl\key.pem
   ```

6. **Follow steps 5-8 from Method 1** above

#### Method 3: Self-Signed Certificate (Development/Testing Only)

**⚠️ WARNING**: Self-signed certificates show security warnings in browsers. Use only for testing!

1. **Generate self-signed certificate**:
   ```cmd
   mkdir deployment-package\ssl
   openssl req -x509 -nodes -days 365 -newkey rsa:2048 ^
     -keyout deployment-package\ssl\key.pem ^
     -out deployment-package\ssl\cert.pem
   ```

2. **Fill in certificate information** when prompted

3. **Follow steps 5-7 from Method 1** above

### SSL Configuration in nginx

The nginx configuration file (`nginx/default.conf`) includes:

**Security Headers** (already enabled on HTTP):
```nginx
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-XSS-Protection "1; mode=block" always;
```

**Additional HTTPS Security Headers** (enabled when you uncomment HTTPS block):
```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

**SSL Protocols and Ciphers** (already configured):
```nginx
ssl_protocols TLSv1.2 TLSv1.3;
ssl_ciphers HIGH:!aNULL:!MD5;
ssl_prefer_server_ciphers on;
```

### Firewall Configuration for SSL

**Allow HTTPS traffic**:
```cmd
netsh advfirewall firewall add rule name="JetControl HTTPS" dir=in action=allow protocol=TCP localport=443
```

**Verify firewall rules**:
```cmd
netsh advfirewall firewall show rule name="JetControl HTTPS"
```

---

## Post-Deployment

### Step 1: Configure Windows Firewall

**Allow HTTP (port 80)**:
```cmd
netsh advfirewall firewall add rule name="JetControl HTTP" dir=in action=allow protocol=TCP localport=80
```

**Allow HTTPS (port 443)** - if using SSL:
```cmd
netsh advfirewall firewall add rule name="JetControl HTTPS" dir=in action=allow protocol=TCP localport=443
```

**Allow PgAdmin (port 5050)** - optional, for database management:
```cmd
netsh advfirewall firewall add rule name="JetControl PgAdmin" dir=in action=allow protocol=TCP localport=5050
```

**Verify rules**:
```cmd
netsh advfirewall firewall show rule name=all | findstr "JetControl"
```

### Step 2: Access Application

Once services are healthy, access at:

| Service | URL | Purpose |
|---------|-----|---------|
| **Application** | http://YOUR_SERVER_IP or http://localhost | Main application (via nginx) |
| **Backend API** | http://YOUR_SERVER_IP/api/ | REST API endpoints |
| **Django Admin** | http://YOUR_SERVER_IP/admin/ | Django administration panel |
| **PgAdmin** | http://YOUR_SERVER_IP:5050 | Database management tool |

**With SSL enabled**:
- Replace `http://` with `https://`
- Use your actual domain name

### Step 3: Create Admin User (if needed)

If no admin user exists:

```cmd
docker exec -it backend python manage.py createsuperuser
```

Follow prompts to create:
- Username
- Email
- Password

### Step 4: Test Functionality

1. **Login Test**:
   - Navigate to application URL
   - Login with admin credentials
   - Verify dashboard loads

2. **Create Test Invoice**:
   - Create a new invoice
   - Upload a document
   - Generate PDF

3. **Email Test** (if configured):
   - Trigger an email notification
   - Verify email received

4. **Database Access**:
   - Access PgAdmin at port 5050
   - Login with credentials from .env
   - Add server connection:
     - Host: postgres-db
     - Port: 5432
     - Username: postgres
     - Password: (from DB_PASSWORD in .env)

### Step 5: Setup Automated Backups

**Using Windows Task Scheduler**:

1. Open Task Scheduler (`taskschd.msc`)

2. Create New Task:
   - Name: "JetControl Daily Backup"
   - Run whether user is logged on or not
   - Run with highest privileges

3. Trigger:
   - Daily at 2:00 AM
   - Repeat every day

4. Action:
   - Program: `C:\path\to\deployment-package\backup-database.bat`
   - Start in: `C:\path\to\deployment-package\`

5. Save and test:
   ```cmd
   schtasks /run /tn "JetControl Daily Backup"
   ```

---

## Management Commands

### Service Management

**View all services**:
```cmd
docker-compose ps
```

**Restart specific service**:
```cmd
docker-compose restart backend
docker-compose restart frontend
docker-compose restart nginx
```

**Restart all services**:
```cmd
docker-compose restart
```

**Stop all services**:
```cmd
stop-services.bat
# or
docker-compose down
```

**Start services**:
```cmd
start-services.bat
# or
docker-compose up -d
```

### Log Management

**View all logs**:
```cmd
view-logs.bat
# or
docker-compose logs -f
```

**View specific service logs**:
```cmd
docker-compose logs backend
docker-compose logs frontend
docker-compose logs nginx
docker-compose logs db
docker-compose logs pgadmin
```

**View last 100 lines**:
```cmd
docker-compose logs --tail=100
```

**Follow logs**:
```cmd
docker-compose logs -f backend
```

### Container Management

**Access backend container**:
```cmd
docker exec -it backend bash
```

**Access database**:
```cmd
docker exec -it postgres-db psql -U postgres
```

**Run Django management commands**:
```cmd
# Create superuser
docker exec -it backend python manage.py createsuperuser

# Run migrations
docker exec -it backend python manage.py migrate

# Collect static files
docker exec -it backend python manage.py collectstatic

# Django shell
docker exec -it backend python manage.py shell
```

### Resource Monitoring

**View resource usage**:
```cmd
docker stats
```

**View disk usage**:
```cmd
docker system df
```

**Check service health**:
```cmd
check-status.bat
```

---

## Troubleshooting

### Services Won't Start

**1. Check Docker is running**:
```cmd
docker info
```

If error, start Docker Desktop.

**2. Check logs**:
```cmd
view-logs.bat
```

**3. Common issues**:

**Port already in use**:
```
Error: port is already allocated
```
**Solution**: Stop conflicting service or change port in `docker-compose.yml`

**Cannot connect to Docker daemon**:
```
Error: Cannot connect to the Docker daemon
```
**Solution**: Start Docker Desktop as Administrator

**Out of disk space**:
```
Error: no space left on device
```
**Solution**: Clean Docker resources:
```cmd
docker system prune -a
```

### Database Connection Errors

**1. Check database is healthy**:
```cmd
docker-compose ps db
```

Should show "Up (healthy)"

**2. Verify password**:
Check `DB_PASSWORD` in `.env` matches in all locations

**3. Check database logs**:
```cmd
docker-compose logs db
```

**4. Reset database** (⚠️ destroys data):
```cmd
docker-compose down -v
docker-compose up -d
```

### Frontend Can't Connect to Backend

**1. Check CORS settings**:
Edit `.env`:
```bash
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://YOUR_SERVER_IP:3000
```

**2. Check backend health**:
```cmd
curl http://localhost:8000/api/health/
```

**3. Check nginx logs**:
```cmd
docker-compose logs nginx
```

### SSL Certificate Errors

**Certificate not trusted**:
- Ensure certificate chain is complete
- Check certificate expiration date
- Verify domain name matches certificate

**SSL handshake failed**:
- Check certificate file paths in nginx config
- Verify certificate files are readable
- Check SSL protocols in nginx config

**Check certificate expiration**:
```cmd
openssl x509 -in deployment-package\ssl\cert.pem -noout -enddate
```

### Performance Issues

**1. Increase Docker resources**:
- Open Docker Desktop
- Settings > Resources
- Increase CPU and Memory allocation

**2. Check resource usage**:
```cmd
docker stats
```

**3. Optimize Gunicorn workers**:
Edit `backend/Dockerfile`:
```dockerfile
CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "4", ...]
```

**4. Enable caching** (advanced):
Add Redis for caching (requires additional configuration)

### Permission Errors

**Solution 1**: Run Command Prompt as Administrator

**Solution 2**: Check folder permissions:
```cmd
icacls deployment-package /grant Users:(OI)(CI)F /T
```

---

## Backup and Restore

### Database Backup

**Using helper script** (recommended):
```cmd
backup-database.bat
```

Creates timestamped backup in `backups/` folder.

**Manual backup**:
```cmd
docker exec postgres-db pg_dump -U postgres -F c postgres > backup.sql
```

**Backup to specific location**:
```cmd
docker exec postgres-db pg_dump -U postgres -F c postgres > C:\Backups\JetControl\backup_%date:~-4,4%%date:~-10,2%%date:~-7,2%.sql
```

### Database Restore

**1. Stop services**:
```cmd
stop-services.bat
```

**2. Start only database**:
```cmd
docker-compose up -d db
```

**3. Restore backup**:
```cmd
docker exec -i postgres-db pg_restore -U postgres -d postgres -c < backups\jetcontrol_backup_20260124_1430.sql
```

**4. Start all services**:
```cmd
start-services.bat
```

### Media Files Backup

**Backup uploaded files**:
```cmd
xcopy /E /I /Y deployment-package\media C:\Backups\JetControl\media_%date:~-4,4%%date:~-10,2%%date:~-7,2%
xcopy /E /I /Y deployment-package\documents C:\Backups\JetControl\documents_%date:~-4,4%%date:~-10,2%%date:~-7,2%
```

**Restore media files**:
```cmd
xcopy /E /I /Y C:\Backups\JetControl\media_20260124 deployment-package\media
xcopy /E /I /Y C:\Backups\JetControl\documents_20260124 deployment-package\documents
```

### Complete Backup Strategy

**Create comprehensive backup script** (`full-backup.bat`):
```batch
@echo off
set BACKUP_DIR=C:\Backups\JetControl
set DATE=%date:~-4,4%%date:~-10,2%%date:~-7,2%

mkdir %BACKUP_DIR%\%DATE%

REM Backup database
docker exec postgres-db pg_dump -U postgres -F c postgres > %BACKUP_DIR%\%DATE%\database.sql

REM Backup media files
xcopy /E /I /Y deployment-package\media %BACKUP_DIR%\%DATE%\media
xcopy /E /I /Y deployment-package\documents %BACKUP_DIR%\%DATE%\documents

REM Backup configuration
copy deployment-package\.env %BACKUP_DIR%\%DATE%\.env.backup

echo Backup completed: %BACKUP_DIR%\%DATE%
```

**Schedule with Task Scheduler** for daily execution at 2 AM.

---

## Additional Resources

### Documentation Files

> **Note:** this file is kept for reference. The procedure actually used on the server is the
> numbered PowerShell scripts of `deploiement-serveur/`, described in the documents below.

- **Fresh install**: `deploiement-serveur/INSTALLATION_NEUVE.md`
- **Update an existing install**: `deploiement-serveur/PROCEDURE_MISE_A_JOUR.md`
- **Hypersoft exchange**: `deploiement-serveur/docs/HYPERSOFT_INTEGRATION.md`
- **Roles and access**: `deploiement-serveur/docs/ROLES_ET_ACCES.md`
- **Project state and calculation rules**: `MEMOIRE_PROJET.md`

### Architecture

The application uses a microservices architecture with:

- **Nginx**: Reverse proxy, SSL termination, static file serving
- **Frontend**: Next.js application (React)
- **Backend**: Django REST API
- **Database**: PostgreSQL
- **PgAdmin**: Database management (optional)

All services communicate through a dedicated Docker network (`jetcontrol-network`).

### Port Reference

| Service | Internal Port | External Port | Purpose |
|---------|--------------|---------------|---------|
| Nginx | 80/443 | 80/443 | Web traffic |
| Frontend | 3000 | - | Next.js (via nginx) |
| Backend | 8000 | - | Django API (via nginx) |
| PostgreSQL | 5432 | 5433 | Database |
| PgAdmin | 80 | 5050 | DB Management |

### Support

For technical assistance:
- Review troubleshooting section above
- Check service logs with `view-logs.bat`
- Review `PRODUCTION_GUIDE.md` for detailed information
- Contact system administrator

### Security Reminders

- ✅ Change all passwords in `.env`
- ✅ Keep Docker and images updated
- ✅ Enable HTTPS/SSL for production
- ✅ Regular backups (daily recommended)
- ✅ Monitor logs for suspicious activity
- ✅ Restrict PgAdmin access to local network
- ❌ Never commit `.env` file to version control
- ❌ Never use DEBUG=True in production

---

**JetControl Deployment Guide** | Version 1.0 | January 2026
