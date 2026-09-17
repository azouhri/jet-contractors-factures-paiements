# SUR LE PORTABLE - prepare le dossier de la cle USB a partir du code commite.
#
#   cd C:\DevOps\MUSTAPHA_JET_CONTROL\JecControl\deploiement-serveur
#   .\preparer-cle-usb.ps1 [-Cle ..\..\JetContractors-USB] [-SansConstruction]
#
# - refuse si des fichiers ne sont pas commites (la cle doit correspondre a un commit) ;
# - reconstruit les images jetcontractors-backend et jetcontractors-frontend (sauf -SansConstruction) ;
# - enregistre les 4 images dans <cle>\images\ ;
# - copie scripts, configuration, outils et guides (pas archives\) ;
# - ne remplace JAMAIS <cle>\.env (mots de passe du serveur) ; le cree depuis .env.modele s'il manque ;
# - ecrit <cle>\VERSION.txt.
# Les fichiers de la cle qui n'existent plus ici sont listes (pas supprimes).

param([string]$Cle = (Join-Path $PSScriptRoot "..\..\JetContractors-USB"), [switch]$SansConstruction)

$ErrorActionPreference = "Continue"
$ici = $PSScriptRoot
$depot = Resolve-Path (Join-Path $ici "..")
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }

Write-Host "`n=== 1. Version ===" -ForegroundColor Cyan
$sale = git -C $depot status --porcelain
if ($sale) { $sale | Select-Object -First 10; Stop-Err "fichiers non commites : faire le commit d'abord" }
$commit = git -C $depot log -1 --format="%h %ad %s" --date=format:"%Y-%m-%d %H:%M"
Write-Host "   $commit"

if (-not $SansConstruction) {
    Write-Host "`n=== 2. Construction des images ===" -ForegroundColor Cyan
    docker build -t jetcontractors-backend:latest (Join-Path $depot "backend")
    if ($LASTEXITCODE -ne 0) { Stop-Err "construction du backend" }
    docker build -t jetcontractors-frontend:latest (Join-Path $depot "frontend")
    if ($LASTEXITCODE -ne 0) { Stop-Err "construction du frontend" }
}

Write-Host "`n=== 3. Enregistrement des images ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Force (Join-Path $Cle "images") | Out-Null
$images = [ordered]@{
    "jetcontractors-backend.tar" = "jetcontractors-backend:latest"
    "jetcontractors-frontend.tar" = "jetcontractors-frontend:latest"
    "postgres-15.tar" = "postgres:15"
    "nginx-alpine.tar" = "nginx:alpine"
}
$empreintes = @()
foreach ($fichier in $images.Keys) {
    $image = $images[$fichier]
    docker image inspect $image *> $null
    if ($LASTEXITCODE -ne 0) { Stop-Err "image absente : $image" }
    $cible = Join-Path $Cle "images\$fichier"
    docker save -o "$cible.tmp" $image
    if ($LASTEXITCODE -ne 0) { Stop-Err "enregistrement de $image" }
    Move-Item "$cible.tmp" $cible -Force
    $id = docker image inspect -f "{{.Id}}" $image
    $empreintes += "$image  $id  $([math]::Round((Get-Item $cible).Length / 1MB)) Mo"
    Write-Host "   $fichier ($([math]::Round((Get-Item $cible).Length / 1MB)) Mo)"
}

Write-Host "`n=== 4. Scripts, configuration et guides ===" -ForegroundColor Cyan
robocopy $ici $Cle /E /XD archives images backups hypersoft_source __pycache__ /XF .env *.log preparer-cle-usb.ps1 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Stop-Err "copie (robocopy $LASTEXITCODE)" }
$envCle = Join-Path $Cle ".env"
if (-not (Test-Path $envCle)) {
    Copy-Item (Join-Path $ici ".env.modele") $envCle
    Write-Host "   [ATTENTION] $envCle cree depuis .env.modele : remplacer les A_REMPLACER" -ForegroundColor Yellow
} else {
    $attendues = Get-Content (Join-Path $ici ".env.modele") | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=' } | ForEach-Object { $Matches[1] }
    $presentes = Get-Content $envCle | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=' } | ForEach-Object { $Matches[1] }
    $manque = $attendues | Where-Object { $_ -notin $presentes }
    if ($manque) { Write-Host "   [ATTENTION] variables absentes de $envCle : $($manque -join ', ')" -ForegroundColor Yellow }
    else { Write-Host "   .env de la cle conserve (toutes les variables presentes)" }
}

# fichiers de la cle qui ne font plus partie de la version
$sources = Get-ChildItem $ici -Recurse -File | ForEach-Object { $_.FullName.Substring($ici.Length).TrimStart('\') }
$orphelins = Get-ChildItem $Cle -Recurse -File | ForEach-Object { $_.FullName.Substring((Resolve-Path $Cle).Path.Length).TrimStart('\') } |
    Where-Object { $_ -notin $sources -and $_ -notmatch '^(images|backups|media|hypersoft_[^\\]*)\\' -and $_ -notin @('.env', 'VERSION.txt') }
if ($orphelins) {
    Write-Host "   Fichiers de la cle absents de cette version (a supprimer a la main) :" -ForegroundColor Yellow
    $orphelins | ForEach-Object { Write-Host "     $_" }
}

@(
    "Version : $commit"
    "Preparee le : $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
    ""
    "Images :"
    $empreintes
) | Out-File (Join-Path $Cle "VERSION.txt") -Encoding utf8
Write-Host "`n[OK] Cle prete : $((Resolve-Path $Cle).Path)" -ForegroundColor Green

exit 0
