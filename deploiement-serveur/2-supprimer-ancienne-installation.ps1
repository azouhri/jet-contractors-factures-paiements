# ETAPE 2 - Suppression de l'ancienne installation (conteneurs, base, images) pour repartir a neuf.
#
#   powershell -ExecutionPolicy Bypass -File .\2-supprimer-ancienne-installation.ps1 -Sauvegarde "C:\JetControl-sauvegardes\avant-reinstallation-AAAA-MM-JJ_HHMM"
#
# Ce qui est supprime (apres confirmation) :
#   - les conteneurs de l'application (projet Docker "jetcontrol") ;
#   - la base de donnees (volume jetcontrol_pgdata) et les fichiers statiques (jetcontrol_backend-static) ;
#   - les images jetcontrol-backend et jetcontrol-frontend (toutes les versions) ;
#   - avec -AussiImagesDeBase : postgres:15 et nginx:alpine (rechargees depuis la cle a l'etape 3).
# Ce qui est garde : le dossier d'installation est RENOMME (ex. C:\JetControl-ancien-2026-09-18_0930),
# rien n'y est efface. Le dossier Hypersoft n'est jamais touche.
#
# -Sauvegarde : dossier cree par l'etape 1 (obligatoire : il doit contenir base.dump).

param(
    [Parameter(Mandatory = $true)][string]$Sauvegarde,
    [string]$Racine = "C:\JetControl",
    [switch]$AussiImagesDeBase
)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

$date = Get-Date -Format "yyyy-MM-dd_HHmm"
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }

docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-Err "Docker n'est pas demarre (lancer Docker Desktop)" }
$dump = Join-Path $Sauvegarde "base.dump"
if (-not (Test-Path $dump)) { Stop-Err "sauvegarde introuvable : $dump (lancer l'etape 1)" }
if ((Get-Item $dump).Length -lt 10000) { Stop-Err "sauvegarde de la base anormalement petite : $dump" }

$projet = "jetcontrol"
$conteneurs = docker ps -a --filter "label=com.docker.compose.project=$projet" --format "{{.Names}}"
$volumes = docker volume ls --filter "label=com.docker.compose.project=$projet" --format "{{.Name}}"
$images = docker images --format "{{.Repository}}:{{.Tag}}" | Where-Object { $_ -match '^jetcontrol-(backend|frontend):' }
if ($AussiImagesDeBase) {
    $images += docker images --format "{{.Repository}}:{{.Tag}}" | Where-Object { $_ -in @("postgres:15", "nginx:alpine") }
}

Write-Host "`n=== Ce qui va etre supprime ===" -ForegroundColor Yellow
Write-Host "Conteneurs : $(if ($conteneurs) { $conteneurs -join ', ' } else { 'aucun' })"
Write-Host "Volumes    : $(if ($volumes) { $volumes -join ', ' } else { 'aucun' })   <- LA BASE DE DONNEES"
Write-Host "Images     : $(if ($images) { $images -join ', ' } else { 'aucune' })"
if (Test-Path $Racine) { Write-Host "Dossier    : $Racine sera renomme en $Racine-ancien-$date (rien n'est efface)" }
Write-Host "Sauvegarde : $Sauvegarde (base.dump $([math]::Round((Get-Item $dump).Length / 1MB, 1)) Mo)"
Write-Host ""
$reponse = Read-Host "Taper SUPPRIMER pour continuer"
if ($reponse -cne "SUPPRIMER") { Write-Host "Annule, rien n'a ete modifie."; exit 0 }

Write-Host "`n--- 1. Arret et suppression des conteneurs et volumes" -ForegroundColor Cyan
if (Test-Path (Join-Path $Racine "docker-compose.yml")) {
    Push-Location $Racine
    docker compose -p $projet down --volumes --remove-orphans
    Pop-Location
}
foreach ($c in (docker ps -a --filter "label=com.docker.compose.project=$projet" --format "{{.Names}}")) { docker rm -f $c | Out-Null }
foreach ($v in (docker volume ls --filter "label=com.docker.compose.project=$projet" --format "{{.Name}}")) { docker volume rm $v | Out-Null }
# anciennes installations sans etiquette de projet
foreach ($c in "postgres-db", "backend", "scheduler", "frontend", "nginx") {
    if (docker ps -a --filter "name=^$c$" --format "{{.Names}}") { docker rm -f $c | Out-Null; Write-Host "   conteneur $c supprime" }
}

Write-Host "`n--- 2. Suppression des images" -ForegroundColor Cyan
foreach ($i in $images) { docker rmi -f $i | Out-Null; Write-Host "   $i" }

Write-Host "`n--- 3. Dossier d'installation" -ForegroundColor Cyan
if (Test-Path $Racine) {
    Move-Item $Racine "$Racine-ancien-$date" -ErrorAction Stop
    Write-Host "   $Racine -> $Racine-ancien-$date"
}

Write-Host "`n--- Controle" -ForegroundColor Cyan
$reste = docker ps -a --format "{{.Names}}" | Where-Object { $_ -in @("postgres-db", "backend", "scheduler", "frontend", "nginx") }
if ($reste) { Stop-Err "conteneurs encore presents : $($reste -join ', ')" }
if (docker volume ls --format "{{.Name}}" | Where-Object { $_ -eq "${projet}_pgdata" }) { Stop-Err "le volume ${projet}_pgdata existe encore" }
Write-Host "[OK] Ancienne installation supprimee. Etape suivante : 3-installer.ps1" -ForegroundColor Green

exit 0
