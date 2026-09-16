# Mise a jour du 17/09/2026 : paiements des factures reprises, actions de paiement, parametres reels.
# A lancer sur le serveur, depuis C:\JetControl :  .\mise-a-jour-2026-09-17\appliquer.ps1
# Le dossier mise-a-jour-2026-09-17 doit contenir images\jetcontrol-backend.tar et images\jetcontrol-frontend.tar.
# Coupure de l'application : 1 a 2 minutes.

Set-Location C:\JetControl
$ici = Join-Path $PSScriptRoot "images"
$date = Get-Date -Format "yyyyMMdd_HHmm"
function Stop-IfFailed($etape) {
    if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] $etape - arret, rien d'autre n'a ete fait" -ForegroundColor Red; exit 1 }
}

Write-Host "`n=== 1. Controles ===" -ForegroundColor Cyan
foreach ($f in "jetcontrol-backend.tar", "jetcontrol-frontend.tar") {
    if (-not (Test-Path (Join-Path $ici $f))) { Write-Host "[ERREUR] fichier manquant : $ici\$f" -ForegroundColor Red; exit 1 }
}

Write-Host "`n=== 2. Sauvegarde de la base ===" -ForegroundColor Cyan
docker exec postgres-db pg_dump -U postgres -F c -f /tmp/avant_maj_$date.dump jetcontrol
Stop-IfFailed "sauvegarde"
docker cp postgres-db:/tmp/avant_maj_$date.dump "backups\avant_maj_$date.dump"
Stop-IfFailed "copie de la sauvegarde"

Write-Host "`n=== 3. Anciennes images gardees pour retour arriere ===" -ForegroundColor Cyan
docker tag jetcontrol-backend:latest jetcontrol-backend:avant-2026-09-17
docker tag jetcontrol-frontend:latest jetcontrol-frontend:avant-2026-09-17

Write-Host "`n=== 4. Chargement des nouvelles images ===" -ForegroundColor Cyan
docker load -i (Join-Path $ici "jetcontrol-backend.tar")
Stop-IfFailed "chargement backend"
docker load -i (Join-Path $ici "jetcontrol-frontend.tar")
Stop-IfFailed "chargement frontend"

Write-Host "`n=== 5. Redemarrage (la base est mise a jour automatiquement) ===" -ForegroundColor Cyan
docker compose up -d
Stop-IfFailed "redemarrage"
Write-Host "   attente du backend..."
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 5
    if ((docker inspect -f "{{.State.Health.Status}}" backend) -eq "healthy") { break }
}
docker ps --format "table {{.Names}}\t{{.Status}}"
docker logs backend 2>&1 | Select-String "Applying|No migrations|Error" | Select-Object -Last 5

Write-Host "`n=== 6. Verifications ===" -ForegroundColor Cyan
curl.exe -s -o NUL -w "   API     : HTTP %{http_code}`n" http://localhost/api/health/
curl.exe -s -o NUL -w "   Accueil : HTTP %{http_code}`n" http://localhost/login
docker compose exec -T backend python -W ignore manage.py shell -c "from django.db.models import Sum; from invoicing.models import Invoice, PaymentRecord, PaymentLine; print('   Factures :', Invoice.objects.count(), '| reglements repris :', PaymentRecord.objects.filter(reference_number='REPRISE-HYPERSOFT').count(), '| lignes sans lot ni avance :', PaymentLine.objects.filter(batch__isnull=True, advance__isnull=True).count()); print('   Reste du :', Invoice.objects.aggregate(s=Sum('remaining_amount'))['s'])"

Write-Host "`n=== 7. Parametres : apercu (rien n'est modifie) ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py configurer_parametres

Write-Host "`n[OK] Mise a jour installee. Sauvegarde : backups\avant_maj_$date.dump" -ForegroundColor Green
Write-Host "Envoyer tout l'affichage. Les parametres ne seront appliques qu'apres verification de l'apercu."
