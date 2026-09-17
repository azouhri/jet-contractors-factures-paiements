# ETAPE 4 - Parametres definitifs, APRES l'import Hypersoft de l'exercice en cours.
#
#   powershell -ExecutionPolicy Bypass -File C:\JetContractors\4-finaliser-parametres.ps1
#
# 1. affiche ce qui sera modifie (rien n'est enregistre) :
#    - TVA 18 % reliee au compte de TVA recuperable 445200 (importe d'Hypersoft) ; TVA 0 % gardee ;
#    - societe : nom JET CONTRACTORS, IFU, ville ; telephone repris d'Hypersoft ;
#    - comptes de banque d'Hypersoft (521...) rappeles pour les creer dans Parametres > Entreprises ;
# 2. demande confirmation, puis applique.
# Options transmises telles quelles : -Ifu, -Adresse, -Telephone, -CompteTva

param(
    [string]$Racine = "C:\JetContractors",
    [string]$Ifu,
    [string]$Adresse,
    [string]$Telephone,
    [string]$CompteTva,
    [switch]$Oui                # applique sans poser la question (lancement non interactif)
)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

Set-Location $Racine
$options = @()
if ($Ifu) { $options += "--ifu", $Ifu }
if ($Adresse) { $options += "--adresse", $Adresse }
if ($Telephone) { $options += "--telephone", $Telephone }
if ($CompteTva) { $options += "--compte-tva", $CompteTva }

Write-Host "`n=== Import Hypersoft deja fait ? ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py shell -v 0 -c "from invoicing.models import GLAccount, Supplier, HypersoftFolder; print('   Comptes :', GLAccount.objects.count(), '| Fournisseurs :', Supplier.objects.count(), '| Dossiers :', ', '.join(f'{f.name} ({f.fiscal_year})' for f in HypersoftFolder.objects.order_by('fiscal_year')) or 'aucun')"

Write-Host "`n=== Apercu (rien n'est modifie) ===" -ForegroundColor Cyan
docker compose exec -T backend python -W ignore manage.py configurer_parametres @options
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERREUR] voir le message ci-dessus (le plus souvent : importer d'abord l'exercice en cours depuis la page Import Hypersoft)" -ForegroundColor Red
    exit 1
}
if (-not $Oui -and (Read-Host "`nAppliquer ces changements ? (o/n)") -ne "o") { Write-Host "Rien n'a ete modifie."; exit 0 }
docker compose exec -T backend python -W ignore manage.py configurer_parametres --executer @options
if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] parametres non appliques" -ForegroundColor Red; exit 1 }
Write-Host "`n[OK] Parametres appliques." -ForegroundColor Green
Write-Host "Dans l'application, Parametres > Entreprises : creer chaque compte bancaire reel et le relier a son compte 521... ."

exit 0
