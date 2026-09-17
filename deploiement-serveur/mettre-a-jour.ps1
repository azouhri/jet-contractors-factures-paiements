# Mise a jour d'une installation existante avec une nouvelle version (sans perte de donnees).
#
#   powershell -ExecutionPolicy Bypass -File <dossier de la nouvelle version>\mettre-a-jour.ps1
#
# Le dossier de la nouvelle version (cle USB) contient images\jetcontractors-backend.tar,
# images\jetcontractors-frontend.tar, docker-compose.yml, nginx\, les scripts et les guides.
# Le .env du serveur n'est jamais remplace.
#
# Etapes : sauvegarde (base + configuration + images precedentes) -> copie des scripts ->
# chargement des images -> redemarrage (la base est mise a jour automatiquement) -> controles.
# Retour arriere : voir PROCEDURE_MISE_A_JOUR.md.

param([string]$Racine = "C:\JetContractors")

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

$ici = $PSScriptRoot
$date = Get-Date -Format "yyyyMMdd_HHmm"
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }
function Stop-IfFailed($etape) { if ($LASTEXITCODE -ne 0) { Stop-Err $etape } }

Write-Host "`n=== 1. Controles ===" -ForegroundColor Cyan
foreach ($f in "images\jetcontractors-backend.tar", "images\jetcontractors-frontend.tar", "docker-compose.yml") {
    if (-not (Test-Path (Join-Path $ici $f))) { Stop-Err "fichier manquant : $ici\$f" }
}
if (-not (Test-Path (Join-Path $Racine ".env"))) { Stop-Err "aucune installation dans $Racine" }
if ((Resolve-Path $ici).Path.TrimEnd('\') -eq (Resolve-Path $Racine).Path.TrimEnd('\')) {
    Stop-Err "lancer ce script depuis le dossier de la nouvelle version (cle USB), pas depuis $Racine"
}
Set-Location $Racine
if ((docker inspect -f "{{.State.Running}}" jetcontractors-db 2>$null) -ne "true") { Stop-Err "la base (jetcontractors-db) ne tourne pas" }

Write-Host "`n=== 2. Sauvegardes ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Force backups | Out-Null
docker exec jetcontractors-db pg_dump -U postgres -F c -f /tmp/avant_maj.dump jetcontractors
Stop-IfFailed "sauvegarde de la base"
docker cp jetcontractors-db:/tmp/avant_maj.dump "backups\avant_maj_$date.dump"
Stop-IfFailed "copie de la sauvegarde"
Copy-Item docker-compose.yml "backups\docker-compose.yml.avant_maj_$date"
Copy-Item .env "backups\env.avant_maj_$date"
foreach ($img in "jetcontractors-backend", "jetcontractors-frontend") { docker tag "${img}:latest" "${img}:avant-$date" }
Write-Host "   backups\avant_maj_$date.dump ; images precedentes : jetcontractors-*:avant-$date"

Write-Host "`n=== 3. Scripts et configuration ===" -ForegroundColor Cyan
robocopy $ici $Racine /E /XD images archives backups media hypersoft_dossier hypersoft_export hypersoft_extract hypersoft_source /XF .env .env.modele VERSION.txt *.log /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Stop-Err "copie des fichiers (robocopy $LASTEXITCODE)" }
docker compose config --quiet
if ($LASTEXITCODE -ne 0) {
    Copy-Item "backups\docker-compose.yml.avant_maj_$date" docker-compose.yml -Force
    Stop-Err "configuration invalide : ancien docker-compose.yml remis, rien d'autre n'a change"
}

Write-Host "`n=== 4. Nouvelles images ===" -ForegroundColor Cyan
foreach ($img in "jetcontractors-backend", "jetcontractors-frontend") {
    docker load -i (Join-Path $ici "images\$img.tar") | Out-Null
    Stop-IfFailed "chargement $img"
}

Write-Host "`n=== 5. Redemarrage ===" -ForegroundColor Cyan
# --force-recreate : une nouvelle image sous le meme nom ne suffit pas a Docker pour recreer un conteneur
docker compose up -d --force-recreate backend scheduler frontend nginx
Stop-IfFailed "redemarrage"
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    if ((docker inspect -f "{{.State.Health.Status}}" jetcontractors-backend) -eq "healthy") { break }
}
foreach ($c in "backend", "frontend") {
    if ((docker inspect -f "{{.Image}}" "jetcontractors-$c") -ne (docker image inspect -f "{{.Id}}" "jetcontractors-${c}:latest")) {
        Stop-Err "$c ne tourne pas sur la nouvelle image"
    }
}
docker logs jetcontractors-backend 2>&1 | Select-String "Applying|No migrations|Error" | Select-Object -Last 8

Write-Host "`n=== 6. Controles ===" -ForegroundColor Cyan
& (Join-Path $Racine "5-verifier-installation.ps1") -Racine $Racine
Write-Host "`nSauvegarde avant mise a jour : backups\avant_maj_$date.dump"

exit 0
