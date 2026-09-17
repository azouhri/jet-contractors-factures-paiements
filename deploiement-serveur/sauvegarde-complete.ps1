# Sauvegarde complete du serveur dans un seul fichier .zip, a ramener hors du serveur.
# Contient : base de donnees, .env (mots de passe), docker-compose.yml, documents (media),
# extractions et rapports Hypersoft, scripts. Fichier confidentiel : ne pas le partager.
# Le dossier hypersoft_dossier n'est pas inclus (copie des dossiers Hypersoft, deja sauvegardes).

Set-Location C:\JetContractors
$date = Get-Date -Format "yyyy-MM-dd_HHmm"
$kit = "C:\JetContractors\backups\kit-$date"
$zip = "C:\JetContractors\backups\sauvegarde-serveur-$date.zip"
New-Item -ItemType Directory -Force $kit | Out-Null

Write-Host "`n=== 1. Base de donnees ===" -ForegroundColor Cyan
docker exec jetcontractors-db pg_dump -U postgres -F c -f /tmp/jetcontractors.dump jetcontractors
if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] sauvegarde de la base" -ForegroundColor Red; exit 1 }
docker cp jetcontractors-db:/tmp/jetcontractors.dump "$kit\jetcontractors.dump"
if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] copie de la base" -ForegroundColor Red; exit 1 }

Write-Host "`n=== 2. Configuration, documents et extractions ===" -ForegroundColor Cyan
Copy-Item .env, docker-compose.yml "$kit\"
Get-ChildItem -File -Include *.bat, *.ps1, *.vbs, *.md, *.txt -Path C:\JetContractors\* | Copy-Item -Destination "$kit\"
foreach ($d in "media", "hypersoft_extract", "hypersoft_export", "nginx") {
    if (Test-Path $d) { Copy-Item $d "$kit\$d" -Recurse }
}
docker images jetcontractors-backend --format "{{.Tag}} {{.ID}} {{.CreatedAt}}" | Out-File "$kit\images.txt"
docker compose exec -T backend python -W ignore manage.py shell -v 0 -c "from invoicing.models import Invoice, Supplier, Article, GLAccount; print('Factures', Invoice.objects.count(), 'Fournisseurs', Supplier.objects.count(), 'Articles', Article.objects.count(), 'Comptes', GLAccount.objects.count())" | Out-File "$kit\contenu.txt"

Write-Host "`n=== 3. Archive ===" -ForegroundColor Cyan
Compress-Archive -Path "$kit\*" -DestinationPath $zip -Force
Remove-Item $kit -Recurse -Force
$taille = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host "[OK] $zip ($taille Mo)" -ForegroundColor Green
Write-Host "A copier sur le portable avec le transfert de fichiers AnyDesk."
