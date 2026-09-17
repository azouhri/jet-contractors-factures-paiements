# Mise a jour du 17/09/2026 :
#   - paiements des factures reprises, actions de paiement, parametres reels (societe, TVA)
#   - page "Import Hypersoft" (menu Comptabilite) : analyse et import d'un dossier Hypersoft
#   - devises : messages clairs ; comptes renommes en @jet-contractors.bj (DG : admin@jet-contractors.bj)
#   - nouvelle presentation aux couleurs de Jet Contractors
#
# A lancer sur le serveur, depuis C:\JetControl :
#   .\mise-a-jour-2026-09-17\appliquer.ps1 -DossierHypersoft "C:\chemin\du\dossier\Hypersoft"
# -DossierHypersoft : dossier qui contient les dossiers de societe (CRJETC-26, ...). Il est
# partage avec JetControl en LECTURE SEULE. Sans ce parametre, la page Import Hypersoft
# indiquera que le dossier n'est pas partage (a faire plus tard avec ce meme script).
#
# Le dossier mise-a-jour-2026-09-17 doit contenir images\jetcontrol-backend.tar,
# images\jetcontrol-frontend.tar et fichiers\docker-compose.yml. Coupure : 1 a 2 minutes.

# -Racine : dossier d'installation (C:\JetControl par defaut ; autre valeur pour une repetition).
param([string]$DossierHypersoft, [string]$Racine = "C:\JetControl")

Set-Location $Racine
$ici = $PSScriptRoot
$date = Get-Date -Format "yyyyMMdd_HHmm"
function Stop-IfFailed($etape) {
    if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] $etape - arret" -ForegroundColor Red; exit 1 }
}

Write-Host "`n=== 1. Controles ===" -ForegroundColor Cyan
foreach ($f in "images\jetcontrol-backend.tar", "images\jetcontrol-frontend.tar", "fichiers\docker-compose.yml") {
    if (-not (Test-Path (Join-Path $ici $f))) { Write-Host "[ERREUR] fichier manquant : $ici\$f" -ForegroundColor Red; exit 1 }
}
if ($DossierHypersoft) {
    $DossierHypersoft = $DossierHypersoft.TrimEnd('\')
    if (-not (Test-Path $DossierHypersoft -PathType Container)) {
        Write-Host "[ERREUR] dossier Hypersoft introuvable : $DossierHypersoft" -ForegroundColor Red; exit 1
    }
    $societes = Get-ChildItem $DossierHypersoft -Directory -Depth 1 -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName "MV.FIC") }
    if (-not $societes) {
        Write-Host "[ERREUR] aucun dossier de societe (avec MV.FIC) dans $DossierHypersoft" -ForegroundColor Red; exit 1
    }
    Write-Host "   Dossiers de societe trouves : $(($societes | Select-Object -First 8 | ForEach-Object Name) -join ', ')"
}

Write-Host "`n=== 2. Sauvegardes ===" -ForegroundColor Cyan
docker exec postgres-db pg_dump -U postgres -F c -f /tmp/avant_maj_$date.dump jetcontrol
Stop-IfFailed "sauvegarde de la base"
docker cp postgres-db:/tmp/avant_maj_$date.dump "backups\avant_maj_$date.dump"
Stop-IfFailed "copie de la sauvegarde"
Copy-Item docker-compose.yml "backups\docker-compose.yml.avant_maj_$date"
Copy-Item .env "backups\env.avant_maj_$date"
# Images de retour arriere : seulement au premier passage (un second passage ne doit pas les ecraser)
foreach ($img in "jetcontrol-backend", "jetcontrol-frontend") {
    docker image inspect "${img}:avant-2026-09-17" *> $null
    if ($LASTEXITCODE -ne 0) { docker tag "${img}:latest" "${img}:avant-2026-09-17" }
}
Write-Host "   base, docker-compose.yml et .env sauvegardes dans backups\ ; anciennes images gardees"

Write-Host "`n=== 3. Configuration ===" -ForegroundColor Cyan
Copy-Item (Join-Path $ici "fichiers\docker-compose.yml") docker-compose.yml -Force
if ($DossierHypersoft) {
    $env_lines = Get-Content .env -Encoding UTF8 | Where-Object { $_ -notmatch '^\s*HYPERSOFT_SOURCE_DIR\s*=' }
    $env_lines += "HYPERSOFT_SOURCE_DIR=$DossierHypersoft"
    [IO.File]::WriteAllLines((Join-Path $Racine ".env"), $env_lines, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "   .env : HYPERSOFT_SOURCE_DIR=$DossierHypersoft (lecture seule)"
}
New-Item -ItemType Directory -Force hypersoft_dossier, hypersoft_extract | Out-Null
docker compose config --quiet
if ($LASTEXITCODE -ne 0) {
    Copy-Item "backups\docker-compose.yml.avant_maj_$date" docker-compose.yml -Force
    Copy-Item "backups\env.avant_maj_$date" .env -Force
    Write-Host "[ERREUR] configuration invalide : anciens fichiers remis, rien d'autre n'a change" -ForegroundColor Red; exit 1
}

Write-Host "`n=== 4. Chargement des nouvelles images ===" -ForegroundColor Cyan
docker load -i (Join-Path $ici "images\jetcontrol-backend.tar")
Stop-IfFailed "chargement backend"
docker load -i (Join-Path $ici "images\jetcontrol-frontend.tar")
Stop-IfFailed "chargement frontend"

Write-Host "`n=== 5. Redemarrage (la base est mise a jour automatiquement) ===" -ForegroundColor Cyan
# --force-recreate : une nouvelle image sous le meme nom (latest) ne suffit pas a Docker pour
# recreer un conteneur ; nginx est recree aussi pour retrouver les nouvelles adresses.
docker compose up -d --force-recreate backend scheduler frontend nginx
Stop-IfFailed "redemarrage"
Write-Host "   attente du backend..."
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 5
    if ((docker inspect -f "{{.State.Health.Status}}" backend) -eq "healthy") { break }
}
docker ps --format "table {{.Names}}\t{{.Status}}"
foreach ($c in "backend", "frontend") {
    $utilisee = docker inspect -f "{{.Image}}" $c
    $chargee = docker image inspect -f "{{.Id}}" "jetcontrol-${c}:latest"
    if ($utilisee -ne $chargee) { Write-Host "[ERREUR] $c ne tourne pas sur la nouvelle image" -ForegroundColor Red; exit 1 }
    Write-Host "   $c : nouvelle image en service"
}
docker logs backend 2>&1 | Select-String "Applying|No migrations|Error" | Select-Object -Last 6

Write-Host "`n=== 6. Verifications ===" -ForegroundColor Cyan
$port = 80
foreach ($ligne in Get-Content .env) { if ($ligne -match '^\s*HTTP_PORT\s*=\s*(\d+)') { $port = $Matches[1] } }
curl.exe -s -o NUL -w "   API     : HTTP %{http_code}`n" "http://localhost:$port/api/health/"
curl.exe -s -o NUL -w "   Accueil : HTTP %{http_code}`n" "http://localhost:$port/login"
docker compose exec -T backend python -W ignore manage.py shell -c "from django.db.models import Sum; from invoicing.models import Invoice, PaymentRecord, PaymentLine; print('   Factures :', Invoice.objects.count(), '| reglements repris :', PaymentRecord.objects.filter(reference_number='REPRISE-HYPERSOFT').count(), '| lignes sans lot ni avance :', PaymentLine.objects.filter(batch__isnull=True, advance__isnull=True).count()); print('   Reste du :', Invoice.objects.aggregate(s=Sum('remaining_amount'))['s'])"
docker compose exec -T backend python -W ignore manage.py shell -c "from invoicing.utils import hypersoft_sync as s; print('   Dossier Hypersoft partage :', s.source_configured(), '| dossiers vus :', len(s.list_source_folders())); w = s.current_work_folder(); print('   Copie de travail :', w)"

Write-Host "`n=== 7. Comptes : adresses @jetcontrol.com -> @jet-contractors.bj (mots de passe inchanges) ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py changer_domaine_emails --executer

Write-Host "`n=== 8. Parametres : apercu (rien n'est modifie) ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py configurer_parametres

Write-Host "`n[OK] Mise a jour installee. Sauvegarde : backups\avant_maj_$date.dump" -ForegroundColor Green
Write-Host "Le DG se connecte desormais avec admin@jet-contractors.bj (meme mot de passe)." -ForegroundColor Yellow
Write-Host "Envoyer tout l'affichage."
