# ETAPE 2 - Suppression de l'ancienne installation (conteneurs, base, images) pour repartir a neuf.
#
#   powershell -ExecutionPolicy Bypass -File .\2-supprimer-ancienne-installation.ps1 -Sauvegarde "C:\JetContractors-sauvegardes\avant-reinstallation-AAAA-MM-JJ_HHMM"
#
# -Sauvegarde : dossier cree par l'etape 1 (obligatoire : il doit contenir base.dump)
# -Racine     : installation a supprimer (defaut C:\JetControl)
# -AussiImagesDeBase : supprime aussi postgres:15 et nginx:alpine (rechargees a l'etape 3)
#
# Ce qui est supprime, apres avoir tape SUPPRIMER :
#   - les conteneurs de cette installation (noms lus dans son docker-compose.yml) ;
#   - sa base de donnees et ses fichiers statiques (volumes Docker du projet) ;
#   - les images de l'application qu'elle utilisait (toutes les versions).
# Ce qui est garde : le dossier d'installation est RENOMME (ex. C:\JetControl-ancien-2026-09-18_0930),
# rien n'y est efface. Le dossier Hypersoft n'est jamais touche.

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
$fichierCompose = Join-Path $Racine "docker-compose.yml"
if (-not (Test-Path $fichierCompose)) { Stop-Err "aucune installation dans $Racine" }

$compose = Get-Content $fichierCompose -Raw
$projet = if ($compose -match '(?m)^name:\s*(\S+)') { $Matches[1] } else { "jetcontrol" }
$noms = [regex]::Matches($compose, 'container_name:\s*(\S+)') | ForEach-Object { $_.Groups[1].Value }
$conteneurs = @(docker ps -a --format "{{.Names}}" | Where-Object { $_ -in $noms })
$conteneurs += @(docker ps -a --filter "label=com.docker.compose.project=$projet" --format "{{.Names}}" | Where-Object { $_ -notin $conteneurs })
$volumes = @(docker volume ls --filter "label=com.docker.compose.project=$projet" --format "{{.Name}}")
$depots = @($conteneurs | ForEach-Object { (docker inspect -f "{{.Config.Image}}" $_) -replace ':[^:/]+$', '' } |
    Where-Object { $_ -match '(backend|frontend)$' } | Sort-Object -Unique)
$images = @(docker images --format "{{.Repository}}:{{.Tag}}" | Where-Object { ($_ -replace ':[^:/]+$', '') -in $depots })
if ($AussiImagesDeBase) {
    $images += docker images --format "{{.Repository}}:{{.Tag}}" | Where-Object { $_ -in @("postgres:15", "nginx:alpine") }
}

Write-Host "`n=== Ce qui va etre supprime ($Racine, projet $projet) ===" -ForegroundColor Yellow
Write-Host "Conteneurs : $(if ($conteneurs) { $conteneurs -join ', ' } else { 'aucun' })"
Write-Host "Volumes    : $(if ($volumes) { $volumes -join ', ' } else { 'aucun' })   <- LA BASE DE DONNEES"
Write-Host "Images     : $(if ($images) { $images -join ', ' } else { 'aucune' })"
Write-Host "Dossier    : $Racine sera renomme en $Racine-ancien-$date (rien n'est efface)"
Write-Host "Sauvegarde : $Sauvegarde (base.dump $([math]::Round((Get-Item $dump).Length / 1MB, 1)) Mo)"
Write-Host ""
$reponse = Read-Host "Taper SUPPRIMER pour continuer"
if ($reponse -cne "SUPPRIMER") { Write-Host "Annule, rien n'a ete modifie."; exit 0 }

Write-Host "`n--- 1. Conteneurs et volumes" -ForegroundColor Cyan
Push-Location $Racine
docker compose -p $projet down --volumes --remove-orphans
Pop-Location
foreach ($c in $conteneurs) {
    if (docker ps -a --filter "name=^$c$" --format "{{.Names}}") { docker rm -f $c | Out-Null; Write-Host "   conteneur $c supprime" }
}
foreach ($v in $volumes) {
    if (docker volume ls --filter "name=^$v$" --format "{{.Name}}") { docker volume rm $v | Out-Null; Write-Host "   volume $v supprime" }
}

Write-Host "`n--- 2. Images" -ForegroundColor Cyan
foreach ($i in $images) { docker rmi -f $i | Out-Null; Write-Host "   $i" }

Write-Host "`n--- 3. Dossier d'installation" -ForegroundColor Cyan
Move-Item $Racine "$Racine-ancien-$date" -ErrorAction Stop
Write-Host "   $Racine -> $Racine-ancien-$date"

Write-Host "`n--- Controle" -ForegroundColor Cyan
$reste = docker ps -a --format "{{.Names}}" | Where-Object { $_ -in $conteneurs }
if ($reste) { Stop-Err "conteneurs encore presents : $($reste -join ', ')" }
$resteV = docker volume ls --format "{{.Name}}" | Where-Object { $_ -in $volumes }
if ($resteV) { Stop-Err "volumes encore presents : $($resteV -join ', ')" }
Write-Host "[OK] Ancienne installation supprimee. Etape suivante : 3-installer.ps1" -ForegroundColor Green

exit 0
