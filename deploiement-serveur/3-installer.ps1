# ETAPE 3 - Installation neuve de l'application (base vide, sans donnees de demonstration).
#
#   powershell -ExecutionPolicy Bypass -File .\3-installer.ps1 -DossierHypersoft "D:\Hypersoft"
#
# Parametres :
#   -DossierHypersoft  dossier du serveur qui contient les dossiers de societe Hypersoft
#                      (CRJETC-24, CRJETC-25, CRJETC-26...). Partage en LECTURE SEULE.
#   -Racine            dossier d'installation (defaut C:\JetControl ; il ne doit pas exister)
#   -FichierEnv        configuration a utiliser (defaut : le .env de ce dossier)
#   -MotDePassePlusTard  administrateur cree sans mot de passe ; le definir ensuite avec
#                      docker compose exec backend python manage.py changepassword admin@jet-contractors.bj
#
# Ce que fait le script :
#   1. controles (Docker, fichiers, dossier Hypersoft, .env) ;
#   2. copie des scripts, de la configuration et des guides dans -Racine ;
#   3. chargement des 4 images Docker depuis images\ ;
#   4. demarrage (la base est creee et mise a jour automatiquement) ;
#   5. referentiels : roles, devises, TVA 18 % et 0 %, societe JET CONTRACTORS ;
#   6. creation du compte administrateur : LE MOT DE PASSE EST DEMANDE A L'ECRAN ;
#   7. verifications.
# Ensuite : import Hypersoft depuis l'application (voir INSTALLATION_NEUVE.md), puis etape 4.

param(
    [string]$DossierHypersoft,
    [string]$Racine = "C:\JetControl",
    [string]$FichierEnv,
    [switch]$MotDePassePlusTard
)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

$ici = $PSScriptRoot
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }
function Stop-IfFailed($etape) { if ($LASTEXITCODE -ne 0) { Stop-Err $etape } }

Write-Host "`n=== 1. Controles ===" -ForegroundColor Cyan
docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-Err "Docker n'est pas demarre (lancer Docker Desktop et attendre l'icone verte)" }
$images = "postgres-15.tar", "nginx-alpine.tar", "jetcontrol-backend.tar", "jetcontrol-frontend.tar"
foreach ($f in $images) { if (-not (Test-Path (Join-Path $ici "images\$f"))) { Stop-Err "image manquante : $ici\images\$f" } }
foreach ($f in "docker-compose.yml", "nginx\default.conf", "nginx\nginx.conf") {
    if (-not (Test-Path (Join-Path $ici $f))) { Stop-Err "fichier manquant : $ici\$f" }
}
if (-not $FichierEnv) { $FichierEnv = Join-Path $ici ".env" }
if (-not (Test-Path $FichierEnv)) { Stop-Err "configuration introuvable : $FichierEnv (partir de .env.modele)" }
$envTexte = Get-Content $FichierEnv -Encoding UTF8
foreach ($cle in "DB_PASSWORD", "SECRET_KEY", "DATABASE_URL", "ALLOWED_HOSTS") {
    $ligne = $envTexte | Where-Object { $_ -match "^\s*$cle\s*=\s*\S" }
    if (-not $ligne) { Stop-Err "$cle manquant ou vide dans $FichierEnv" }
}
if ($envTexte | Where-Object { $_ -match 'A_REMPLACER' }) { Stop-Err "$FichierEnv contient encore des valeurs A_REMPLACER" }
if (Test-Path $Racine) { Stop-Err "$Racine existe deja : lancer d'abord les etapes 1 et 2 (ou choisir -Racine)" }
if (docker ps -a --format "{{.Names}}" | Where-Object { $_ -in @("postgres-db", "backend", "scheduler", "frontend", "nginx") }) {
    Stop-Err "des conteneurs de l'application existent encore : lancer l'etape 2"
}
if ($DossierHypersoft) {
    $DossierHypersoft = $DossierHypersoft.TrimEnd('\')
    if (-not (Test-Path $DossierHypersoft -PathType Container)) { Stop-Err "dossier Hypersoft introuvable : $DossierHypersoft" }
    $societes = Get-ChildItem $DossierHypersoft -Directory -Depth 1 -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName "MV.FIC") }
    if (-not $societes) { Stop-Err "aucun dossier de societe (contenant MV.FIC) dans $DossierHypersoft" }
    Write-Host "   Dossiers Hypersoft : $(($societes | Sort-Object Name | ForEach-Object Name) -join ', ')"
} else {
    Write-Host "   [ATTENTION] -DossierHypersoft non donne : la page Import Hypersoft ne pourra rien lire" -ForegroundColor Yellow
    if ((Read-Host "Continuer quand meme ? (o/n)") -ne "o") { exit 0 }
}
Write-Host "   controles OK"

Write-Host "`n=== 2. Copie dans $Racine ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Force $Racine | Out-Null
robocopy $ici $Racine /E /XD images archives backups /XF .env .env.modele *.log /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Stop-Err "copie des fichiers (robocopy $LASTEXITCODE)" }
$lignes = $envTexte | Where-Object { $_ -notmatch '^\s*#?\s*HYPERSOFT_SOURCE_DIR\s*=' }
if ($DossierHypersoft) { $lignes += "HYPERSOFT_SOURCE_DIR=$DossierHypersoft" }
[IO.File]::WriteAllLines((Join-Path $Racine ".env"), $lignes, (New-Object System.Text.UTF8Encoding($false)))
foreach ($d in "media", "backups", "hypersoft_export", "hypersoft_dossier", "hypersoft_extract") {
    New-Item -ItemType Directory -Force (Join-Path $Racine $d) | Out-Null
}
Set-Location $Racine
docker compose config --quiet
Stop-IfFailed "configuration docker-compose invalide"
Write-Host "   fichiers copies, .env installe$(if ($DossierHypersoft) { " (HYPERSOFT_SOURCE_DIR=$DossierHypersoft)" })"

Write-Host "`n=== 3. Chargement des images (quelques minutes) ===" -ForegroundColor Cyan
foreach ($f in $images) {
    Write-Host "   $f"
    docker load -i (Join-Path $ici "images\$f") | Out-Null
    Stop-IfFailed "chargement de $f"
}
docker images --format "   {{.Repository}}:{{.Tag}}  {{.Size}}" | Where-Object { $_ -match 'jetcontrol|postgres|nginx' }

Write-Host "`n=== 4. Demarrage ===" -ForegroundColor Cyan
docker compose up -d
Stop-IfFailed "demarrage"
Write-Host "   attente du backend (creation de la base, jusqu'a 5 minutes)..."
$pret = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    if ((docker inspect -f "{{.State.Health.Status}}" backend 2>$null) -eq "healthy") { $pret = $true; break }
}
if (-not $pret) { docker compose logs --tail 40 backend; Stop-Err "le backend n'est pas pret (voir les journaux ci-dessus)" }
docker compose ps --format "table {{.Name}}\t{{.Status}}"

Write-Host "`n=== 5. Referentiels ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py installer_referentiels
Stop-IfFailed "referentiels"

Write-Host "`n=== 6. Compte administrateur (admin@jet-contractors.bj) ===" -ForegroundColor Cyan
Write-Host "   Choisir un mot de passe solide (au moins 8 caracteres) et le noter en lieu sur."
if ($MotDePassePlusTard) {
    docker compose exec -T backend python -W ignore manage.py creer_administrateur --mot-de-passe-plus-tard
} else {
    docker compose exec backend python -W ignore manage.py creer_administrateur
}
Stop-IfFailed "creation de l'administrateur"

Write-Host "`n=== 7. Verifications ===" -ForegroundColor Cyan
$port = 80
foreach ($ligne in Get-Content .env) { if ($ligne -match '^\s*HTTP_PORT\s*=\s*(\d+)') { $port = $Matches[1] } }
Start-Sleep -Seconds 10
curl.exe -s -o NUL -w "   API     : HTTP %{http_code}`n" "http://127.0.0.1:$port/api/health/"
curl.exe -s -o NUL -w "   Accueil : HTTP %{http_code} (200 attendu ; si 502, attendre 1 minute)`n" "http://127.0.0.1:$port/login"
docker compose exec -T backend python -W ignore manage.py shell -v 0 -c "from invoicing.utils import hypersoft_sync as s; print('   Dossier Hypersoft partage :', s.source_configured(), '| dossiers de societe vus :', len(s.list_source_folders()))"

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Loopback' } |
    Select-Object -First 1).IPAddress
$adresse = if ($port -eq 80) { "http://$ip/" } else { "http://${ip}:$port/" }
Write-Host "`n[OK] Installation terminee : $adresse" -ForegroundColor Green
Write-Host @"

Suite (voir INSTALLATION_NEUVE.md) :
  A. Se connecter avec admin@jet-contractors.bj et le mot de passe choisi.
  B. Menu Import Hypersoft :
       1) dossier de l'exercice en cours (ex. CRJETC-26) : Analyser, lire le rapport, Importer ;
       2) exercices precedents (CRJETC-25 puis CRJETC-24) : cocher 'Comptabilite seulement', Analyser, Importer.
  C. Lancer 4-finaliser-parametres.ps1 (TVA liee au compte 445200, societe).
  D. Parametres : comptes bancaires reels ; Utilisateurs : creer les comptes (voir utilisateurs.csv de la sauvegarde).
  E. Lancer 5-verifier-installation.ps1.
  F. acces-reseau.bat (administrateur) et installer-surveillance-docker.bat (choix 1).
"@

exit 0
