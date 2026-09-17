# ETAPE 3 - Installation neuve (base vide, sans donnees de demonstration) dans C:\JetContractors.
#
#   powershell -ExecutionPolicy Bypass -File .\3-installer.ps1 -DossierHypersoft "D:\Hypersoft"
#
# Parametres :
#   -DossierHypersoft  dossier du serveur qui contient les dossiers de societe Hypersoft. Il est
#                      seulement LU : les exercices sont COPIES dans C:\JetContractors\hypersoft_source
#                      et l'application ne lit que cette copie.
#   -Societes          exercices a copier (defaut CRJETC-24, CRJETC-25, CRJETC-26)
#   -Racine            dossier d'installation (defaut C:\JetContractors ; il ne doit pas exister)
#   -FichierEnv        configuration a utiliser (defaut : le .env de ce dossier)
#   -MotDePassePlusTard  administrateur cree sans mot de passe ; le definir ensuite avec
#                      docker compose exec backend python manage.py changepassword admin@jet-contractors.bj
#
# Deroulement :
#   1. controles (Docker, fichiers, .env, port HTTP libre) ;
#   2. copie des scripts, de la configuration et des guides dans -Racine ;
#   3. copie des exercices Hypersoft (copier-hypersoft.ps1) ;
#   4. chargement des 4 images Docker ;
#   5. demarrage : base de donnees neuve, migrations (liste affichee) ;
#   6. referentiels : roles, devises, TVA 18 % et 0 %, societe JET CONTRACTORS ;
#   7. compte administrateur : LE MOT DE PASSE EST DEMANDE A L'ECRAN ;
#   8. verifications.
# Ensuite : import Hypersoft dans l'application (INSTALLATION_NEUVE.md), puis etape 4.

param(
    [string]$DossierHypersoft,
    [string[]]$Societes = @("CRJETC-24", "CRJETC-25", "CRJETC-26"),
    [string]$Racine = "C:\JetContractors",
    [string]$FichierEnv,
    [switch]$MotDePassePlusTard
)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
# powershell -File passe "A,B" en une seule chaine : on redecoupe
$Societes = @($Societes | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$ici = $PSScriptRoot
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }
function Stop-IfFailed($etape) { if ($LASTEXITCODE -ne 0) { Stop-Err $etape } }
$conteneurs = "jetcontractors-db", "jetcontractors-backend", "jetcontractors-scheduler", "jetcontractors-frontend", "jetcontractors-nginx"

Write-Host "`n=== 1. Controles ===" -ForegroundColor Cyan
docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-Err "Docker n'est pas demarre (lancer Docker Desktop et attendre l'icone verte)" }
$images = "postgres-15.tar", "nginx-alpine.tar", "jetcontractors-backend.tar", "jetcontractors-frontend.tar"
foreach ($f in $images) { if (-not (Test-Path (Join-Path $ici "images\$f"))) { Stop-Err "image manquante : $ici\images\$f" } }
foreach ($f in "docker-compose.yml", "nginx\default.conf", "nginx\nginx.conf", "copier-hypersoft.ps1") {
    if (-not (Test-Path (Join-Path $ici $f))) { Stop-Err "fichier manquant : $ici\$f" }
}
if (-not $FichierEnv) { $FichierEnv = Join-Path $ici ".env" }
if (-not (Test-Path $FichierEnv)) { Stop-Err "configuration introuvable : $FichierEnv (partir de .env.modele)" }
$envTexte = Get-Content $FichierEnv -Encoding UTF8
foreach ($cle in "DB_NAME", "DB_PASSWORD", "SECRET_KEY", "DATABASE_URL", "ALLOWED_HOSTS") {
    if (-not ($envTexte | Where-Object { $_ -match "^\s*$cle\s*=\s*\S" })) { Stop-Err "$cle manquant ou vide dans $FichierEnv" }
}
if ($envTexte | Where-Object { $_ -match 'A_REMPLACER' }) { Stop-Err "$FichierEnv contient encore des valeurs A_REMPLACER" }
$nomBase = ($envTexte | Where-Object { $_ -match '^\s*DB_NAME\s*=' } | Select-Object -First 1) -replace '^\s*DB_NAME\s*=\s*', ''
$nomBase = $nomBase.Trim()
if (-not ($envTexte | Where-Object { $_ -match "^\s*DATABASE_URL\s*=.*/$nomBase\s*$" })) { Stop-Err "DATABASE_URL ne se termine pas par /$nomBase (DB_NAME)" }
$port = 80
foreach ($ligne in $envTexte) { if ($ligne -match '^\s*HTTP_PORT\s*=\s*(\d+)') { $port = [int]$Matches[1] } }
if (Test-Path $Racine) { Stop-Err "$Racine existe deja (installation precedente ? voir etapes 1 et 2, ou choisir -Racine)" }
$existants = docker ps -a --format "{{.Names}}" | Where-Object { $_ -in $conteneurs }
if ($existants) { Stop-Err "conteneurs deja presents : $($existants -join ', ') (etape 2)" }
$occupe = docker ps --format "{{.Names}} {{.Ports}}" | Where-Object { $_ -match ":$port->" }
if ($occupe) { Stop-Err "le port $port est deja utilise par : $($occupe -join ' ; ') (etape 2, ou HTTP_PORT dans .env)" }
if (-not $DossierHypersoft) {
    Write-Host "   [ATTENTION] -DossierHypersoft non donne : aucun exercice copie (copier-hypersoft.ps1 plus tard)" -ForegroundColor Yellow
    if ((Read-Host "Continuer quand meme ? (o/n)") -ne "o") { exit 0 }
} elseif (-not (Test-Path $DossierHypersoft -PathType Container)) {
    Stop-Err "dossier Hypersoft introuvable : $DossierHypersoft"
}
Write-Host "   controles OK (base $nomBase, port $port)"

Write-Host "`n=== 2. Copie dans $Racine ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Force $Racine | Out-Null
robocopy $ici $Racine /E /XD images archives backups hypersoft_source /XF .env .env.modele VERSION.txt *.log /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Stop-Err "copie des fichiers (robocopy $LASTEXITCODE)" }
foreach ($d in "media", "backups", "hypersoft_export", "hypersoft_dossier", "hypersoft_extract", "hypersoft_source") {
    New-Item -ItemType Directory -Force (Join-Path $Racine $d) | Out-Null
}
# HYPERSOFT_SOURCE_DIR : chemin de la COPIE (sert a comprendre les chemins saisis dans la page Import Hypersoft)
$lignes = @($envTexte | Where-Object { $_ -notmatch '^\s*#?\s*HYPERSOFT_SOURCE_DIR\s*=' })
$lignes += "HYPERSOFT_SOURCE_DIR=$(Join-Path $Racine 'hypersoft_source')"
[IO.File]::WriteAllLines((Join-Path $Racine ".env"), [string[]]$lignes, (New-Object System.Text.UTF8Encoding($false)))
Set-Location $Racine
docker compose config --quiet
Stop-IfFailed "configuration docker-compose invalide"
Write-Host "   fichiers copies, .env installe"

Write-Host "`n=== 3. Copie des exercices Hypersoft (le dossier d'origine est seulement lu) ===" -ForegroundColor Cyan
if ($DossierHypersoft) {
    & (Join-Path $Racine "copier-hypersoft.ps1") -DossierHypersoft $DossierHypersoft -Societes $Societes -Racine $Racine
    Stop-IfFailed "copie des dossiers Hypersoft"
} else { Write-Host "   (aucune copie)" }

Write-Host "`n=== 4. Chargement des images (quelques minutes) ===" -ForegroundColor Cyan
foreach ($f in $images) {
    Write-Host "   $f"
    docker load -i (Join-Path $ici "images\$f") | Out-Null
    Stop-IfFailed "chargement de $f"
}

Write-Host "`n=== 5. Demarrage, base de donnees neuve ===" -ForegroundColor Cyan
docker compose up -d
Stop-IfFailed "demarrage"
Write-Host "   attente du backend (creation de la base et migrations, jusqu'a 5 minutes)..."
$pret = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    if ((docker inspect -f "{{.State.Health.Status}}" jetcontractors-backend 2>$null) -eq "healthy") { $pret = $true; break }
}
if (-not $pret) { docker compose logs --tail 40 backend; Stop-Err "le backend n'est pas pret (voir les journaux ci-dessus)" }
docker compose exec -T backend python -W ignore manage.py migrate --noinput
Stop-IfFailed "migrations"
$plan = docker compose exec -T backend python -W ignore manage.py showmigrations --plan
$attente = $plan | Select-String -SimpleMatch '[ ]'
if ($attente) { $attente; Stop-Err "migrations non appliquees" }
$faites = ($plan | Select-String -SimpleMatch '[X]').Count
Write-Host "   base $nomBase creee, $faites migrations appliquees, aucune en attente"
docker compose ps --format "table {{.Name}}\t{{.Status}}"

Write-Host "`n=== 6. Referentiels ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py installer_referentiels
Stop-IfFailed "referentiels"

Write-Host "`n=== 7. Compte administrateur (admin@jet-contractors.bj) ===" -ForegroundColor Cyan
if ($MotDePassePlusTard) {
    docker compose exec -T backend python -W ignore manage.py creer_administrateur --mot-de-passe-plus-tard
} else {
    Write-Host "   Choisir un mot de passe solide (au moins 8 caracteres) et le noter en lieu sur."
    docker compose exec backend python -W ignore manage.py creer_administrateur
}
Stop-IfFailed "creation de l'administrateur"

Write-Host "`n=== 8. Verifications ===" -ForegroundColor Cyan
Start-Sleep -Seconds 10
curl.exe -s -o NUL -w "   API     : HTTP %{http_code}`n" "http://127.0.0.1:$port/api/health/"
curl.exe -s -o NUL -w "   Accueil : HTTP %{http_code} (200 attendu ; si 502, attendre 1 minute)`n" "http://127.0.0.1:$port/login"
docker compose exec -T backend python -W ignore manage.py shell -v 0 -c "from invoicing.utils import hypersoft_sync as s; print('   Exercices Hypersoft copies et visibles :', len(s.list_source_folders()))"

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Loopback' } |
    Select-Object -First 1).IPAddress
$adresse = if ($port -eq 80) { "http://$ip/" } else { "http://${ip}:$port/" }
Write-Host "`n[OK] Installation terminee : $adresse" -ForegroundColor Green
Write-Host @"

Suite (INSTALLATION_NEUVE.md) :
  A. Se connecter avec admin@jet-contractors.bj.
  B. Menu Import Hypersoft :
       1) CRJETC-26 (exercice en cours) : Analyser, lire le rapport, Importer ;
       2) CRJETC-25 puis CRJETC-24 : cocher 'Comptabilite seulement', Analyser, Importer.
  C. $Racine\4-finaliser-parametres.ps1 (TVA liee au compte 445200, societe).
  D. Parametres : comptes bancaires reels ; Utilisateurs : creer les comptes (utilisateurs.csv de la sauvegarde).
  E. $Racine\5-verifier-installation.ps1 -Dossiers $($Societes -join ',')
  F. acces-reseau.bat (administrateur) et installer-surveillance-docker.bat (choix 1).
"@

exit 0
