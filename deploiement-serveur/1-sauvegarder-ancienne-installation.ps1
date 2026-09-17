# ETAPE 1 - Sauvegarde complete de l'installation actuelle, AVANT de la supprimer.
#
#   powershell -ExecutionPolicy Bypass -File .\1-sauvegarder-ancienne-installation.ps1
#
# Parametres (facultatifs) :
#   -Racine       installation a sauvegarder (defaut C:\JetControl, l'installation actuelle du serveur)
#   -Destination  dossier des sauvegardes, hors de l'installation (defaut C:\JetContractors-sauvegardes)
#   -SansImages   ne pas copier les images actuelles
# Les noms (conteneurs, base) sont lus dans l'installation : ancienne (postgres-db, backend, base
# jetcontrol) ou nouvelle (jetcontractors-db, jetcontractors-backend, base jetcontractors).
#
# Contenu (un dossier date + une archive .zip) :
#   base.dump            base de donnees complete (pg_restore)
#   utilisateurs.csv     comptes (adresse, nom, roles, actif) - sans mot de passe
#   parametres.csv       societe, comptes bancaires, devises, taux de TVA
#   contenu.txt          nombre de factures, fournisseurs, comptes...
#   .env, docker-compose.yml, nginx\, media\, hypersoft_export\, hypersoft_extract\
#   images\              images actuelles de l'application (retour arriere), hors archive .zip
# Fichiers confidentiels (.env contient des mots de passe) : ne pas les partager.

param([string]$Racine = "C:\JetControl", [string]$Destination = "C:\JetContractors-sauvegardes", [switch]$SansImages)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$date = Get-Date -Format "yyyy-MM-dd_HHmm"
$kit = Join-Path $Destination "avant-reinstallation-$date"
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }

Write-Host "`n=== Sauvegarde de $Racine ===" -ForegroundColor Cyan
if (-not (Test-Path (Join-Path $Racine "docker-compose.yml"))) { Stop-Err "aucune installation dans $Racine (docker-compose.yml absent)" }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-Err "Docker n'est pas demarre (lancer Docker Desktop)" }

# noms de l'installation
$compose = Get-Content (Join-Path $Racine "docker-compose.yml") -Raw
$db = if ($compose -match 'container_name:\s*(\S*db)\s') { $Matches[1] } else { "postgres-db" }
$backend = if ($compose -match 'container_name:\s*(\S*backend)\s') { $Matches[1] } else { "backend" }
$base = if ($compose -match 'POSTGRES_DB=\$\{DB_NAME:-(\w+)\}') { $Matches[1] } else { "jetcontrol" }
foreach ($ligne in Get-Content (Join-Path $Racine ".env") -ErrorAction SilentlyContinue) {
    if ($ligne -match '^\s*DB_NAME\s*=\s*(\w+)') { $base = $Matches[1] }
}
Write-Host "   conteneurs : $db, $backend ; base : $base"
if (-not (docker ps --filter "name=^$db$" --format "{{.Names}}")) { Stop-Err "le conteneur $db ne tourne pas : lancer 'docker compose up -d db' dans $Racine" }
New-Item -ItemType Directory -Force $kit | Out-Null
Set-Location $Racine

function Invoke-Django([string]$code) {
    # code Python execute dans le backend (fichier temporaire : evite les problemes d'encodage de PowerShell 5.1)
    $tmp = [IO.Path]::GetTempFileName()
    [IO.File]::WriteAllText($tmp, $code, (New-Object System.Text.UTF8Encoding($false)))
    docker cp $tmp "${backend}:/tmp/script_installation.py" | Out-Null
    Remove-Item $tmp
    docker exec $backend python -W ignore manage.py shell -v 0 -c "exec(open('/tmp/script_installation.py', encoding='utf-8').read())"
}

Write-Host "`n--- 1. Base de donnees" -ForegroundColor Cyan
docker exec $db pg_dump -U postgres -F c -f /tmp/avant-reinstallation.dump $base
if ($LASTEXITCODE -ne 0) { Stop-Err "pg_dump a echoue" }
docker cp "${db}:/tmp/avant-reinstallation.dump" (Join-Path $kit "base.dump")
if ($LASTEXITCODE -ne 0) { Stop-Err "copie de la sauvegarde impossible" }
$taille = (Get-Item (Join-Path $kit "base.dump")).Length
if ($taille -lt 10000) { Stop-Err "sauvegarde de la base anormalement petite ($taille octets)" }
Write-Host "   base.dump : $([math]::Round($taille / 1MB, 1)) Mo"

Write-Host "`n--- 2. Comptes et parametres (lisibles, sans mot de passe)" -ForegroundColor Cyan
if (docker ps --filter "name=^$backend$" --format "{{.Names}}") {
    Invoke-Django @"
import csv, sys
from django.contrib.auth import get_user_model
w = csv.writer(sys.stdout, delimiter=';')
w.writerow(['email', 'nom', 'roles', 'administrateur', 'actif', 'derniere_connexion'])
for u in get_user_model().objects.order_by('email'):
    if not u.email:
        continue
    w.writerow([u.email, getattr(u, 'name', ''), ','.join(u.groups.values_list('name', flat=True)),
                'oui' if u.is_superuser or u.is_staff else 'non', 'oui' if u.is_active else 'non', u.last_login or ''])
"@ | Out-File (Join-Path $kit "utilisateurs.csv") -Encoding utf8
    Invoke-Django @"
import csv, sys
from invoicing.models import Company, CompanyBankAccount, Currency, VATRate
w = csv.writer(sys.stdout, delimiter=';')
for c in Company.objects.all():
    w.writerow(['societe', c.code, c.name, c.tax_id, c.address_street or '', c.address_city or ''])
for b in CompanyBankAccount.objects.all():
    w.writerow(['compte_bancaire', b.code, b.name, b.bank_name, b.account_number, b.currency_id, b.swift_code or '', getattr(b, 'gl_account_id', '') or '', 'actif' if b.is_active else 'inactif'])
for c in Currency.objects.all():
    w.writerow(['devise', c.code, c.name, c.symbol, 'active' if c.active else 'inactive'])
for v in VATRate.objects.all():
    w.writerow(['tva', v.code, v.name, v.rate, v.gl_account_id or '', 'actif' if v.is_active else 'inactif'])
"@ | Out-File (Join-Path $kit "parametres.csv") -Encoding utf8
    Invoke-Django @"
from django.contrib.auth import get_user_model as U
from invoicing.models import Advance, Article, GLAccount, Invoice, PaymentBatch, Supplier
print('Factures', Invoice.objects.count(), '| Fournisseurs', Supplier.objects.count(), '| Articles', Article.objects.count(),
      '| Comptes', GLAccount.objects.count(), '| Lots', PaymentBatch.objects.count(), '| Avances', Advance.objects.count(),
      '| Utilisateurs', U().objects.exclude(email='').count())
"@ | Out-File (Join-Path $kit "contenu.txt") -Encoding utf8
    Get-Content (Join-Path $kit "contenu.txt")
    Write-Host "   utilisateurs.csv et parametres.csv ecrits (pour recreer les comptes et les banques)"
} else {
    Write-Host "   [ATTENTION] $backend arrete : comptes et parametres seulement dans base.dump" -ForegroundColor Yellow
}

Write-Host "`n--- 3. Configuration et fichiers" -ForegroundColor Cyan
foreach ($f in ".env", "docker-compose.yml") { if (Test-Path $f) { Copy-Item $f $kit } }
foreach ($d in "nginx", "media", "hypersoft_export", "hypersoft_extract") {
    if (Test-Path $d) { Copy-Item $d (Join-Path $kit $d) -Recurse }
}
docker images --format "{{.Repository}}:{{.Tag}} {{.ID}} {{.CreatedAt}}" | Out-File (Join-Path $kit "images.txt") -Encoding utf8

Write-Host "`n--- 4. Archive" -ForegroundColor Cyan
$zip = "$kit.zip"
Compress-Archive -Path "$kit\*" -DestinationPath $zip -Force
if (-not (Test-Path $zip)) { Stop-Err "archive non creee" }

if (-not $SansImages) {
    Write-Host "`n--- 5. Images actuelles (retour arriere, quelques minutes)" -ForegroundColor Cyan
    $dossierImages = Join-Path $kit "images"
    New-Item -ItemType Directory -Force $dossierImages | Out-Null
    foreach ($c in $backend, ($backend -replace 'backend$', 'frontend')) {
        if (-not (docker ps -a --filter "name=^$c$" --format "{{.Names}}")) { continue }
        $image = docker inspect -f "{{.Config.Image}}" $c
        $fichier = ($image -replace '[:/]', '_') + ".tar"
        docker save -o (Join-Path $dossierImages $fichier) $image
        if ($LASTEXITCODE -ne 0) { Stop-Err "sauvegarde de l'image $image" }
        Write-Host "   $image -> images\$fichier ($([math]::Round((Get-Item (Join-Path $dossierImages $fichier)).Length / 1MB)) Mo)"
    }
}

Write-Host "`n[OK] Sauvegarde : $kit" -ForegroundColor Green
Write-Host "     Archive    : $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) Mo)" -ForegroundColor Green
Write-Host "Copier l'archive hors du serveur (portable) AVANT l'etape 2."
Write-Host "Etape suivante : 2-supprimer-ancienne-installation.ps1 -Sauvegarde `"$kit`" -Racine `"$Racine`""

exit 0
