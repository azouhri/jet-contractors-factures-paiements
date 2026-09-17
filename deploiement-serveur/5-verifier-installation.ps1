# ETAPE 5 - Verification de l'installation et controle independant du tableau de bord.
#
#   powershell -ExecutionPolicy Bypass -File C:\JetContractors\5-verifier-installation.ps1 -Dossiers CRJETC-24,CRJETC-25,CRJETC-26
#
# 1. services, sante, pages, dossier Hypersoft partage, contenu de la base ;
# 2. si -Dossiers est donne : recalcul de chaque chiffre des 10 onglets du tableau de bord
#    directement depuis les fichiers Hypersoft (lecture seule) et comparaison avec l'application.
#    A lancer juste apres les imports : une ecriture saisie dans Hypersoft depuis l'import
#    apparait comme une difference (refaire l'import puis relancer).

param([string]$Racine = "C:\JetContractors", [string[]]$Dossiers)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

# powershell -File passe "A,B" en une seule chaine : on redecoupe
$Dossiers = @($Dossiers | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
Set-Location $Racine
$ok = $true
function Invoke-Django([string]$code) {
    # code Python execute dans le backend (fichier temporaire : evite les problemes d'encodage de PowerShell 5.1)
    $tmp = [IO.Path]::GetTempFileName()
    [IO.File]::WriteAllText($tmp, $code, (New-Object System.Text.UTF8Encoding($false)))
    docker cp $tmp jetcontractors-backend:/tmp/script_installation.py | Out-Null
    Remove-Item $tmp
    docker exec jetcontractors-backend python -W ignore manage.py shell -v 0 -c "exec(open('/tmp/script_installation.py', encoding='utf-8').read())"
}
function Signaler($message) { Write-Host "[ATTENTION] $message" -ForegroundColor Yellow; $script:ok = $false }

Write-Host "`n=== 1. Services ===" -ForegroundColor Cyan
foreach ($c in "jetcontractors-db", "jetcontractors-backend", "jetcontractors-scheduler", "jetcontractors-frontend", "jetcontractors-nginx") {
    $etat = docker inspect -f "{{.State.Status}}{{if .State.Health}} ({{.State.Health.Status}}){{end}}" $c 2>$null
    if (-not $etat) { Signaler "$c absent"; continue }
    Write-Host ("   {0,-26} {1}" -f $c, $etat)
    if ($etat -notmatch '^running' -or $etat -match 'unhealthy') { Signaler "$c : $etat" }
}
$port = 80
foreach ($ligne in Get-Content .env) { if ($ligne -match '^\s*HTTP_PORT\s*=\s*(\d+)') { $port = $Matches[1] } }
foreach ($page in "api/health/", "login", "dashboard", "hypersoft", "guide") {
    $code = curl.exe -s -o NUL -w "%{http_code}" "http://127.0.0.1:$port/$page"
    Write-Host "   /$page : HTTP $code"
    if ($code -notin @("200", "307", "308")) { Signaler "/$page repond $code" }
}

Write-Host "`n=== 2. Configuration et contenu ===" -ForegroundColor Cyan
$py = @"
from django.contrib.auth import get_user_model
from invoicing.models import (Company, CompanyBankAccount, Currency, GLAccount, HypersoftFolder, Invoice, Supplier,
                              TaxObligation, VATRate)
from invoicing.utils import hypersoft_sync as s
from users.accounts import EMAIL_DOMAIN
U = get_user_model()
print('   Exercices Hypersoft copies (hypersoft_source) :', ', '.join(p.replace(chr(92), '/').split('/')[-1] for p in s.list_source_folders()) or 'aucun')
print('   Dossiers importes         :', ', '.join(f'{f.name} ({f.fiscal_year}, {f.entry_count} ecritures, report {"oui" if f.has_opening_entries else "non"})' for f in HypersoftFolder.objects.order_by('fiscal_year')) or 'aucun')
print('   Comptes', GLAccount.objects.count(), '| Fournisseurs', Supplier.objects.count(), '| Factures', Invoice.objects.count(), '| Devises', Currency.objects.count())
print('   TVA :', ', '.join(f'{v.code} {v.rate}% compte {v.gl_account_id}' for v in VATRate.objects.filter(is_active=True)))
print('   Societe :', ', '.join(f'{c.name} IFU {c.tax_id}' for c in Company.objects.all()), '| comptes bancaires :', CompanyBankAccount.objects.filter(is_active=True).count())
print('   Obligations fiscales :', TaxObligation.objects.filter(is_active=True).count())
users = U.objects.exclude(email='')
users = users.filter(email__contains='@')
print('   Utilisateurs :', users.count(), '| administrateurs :', ', '.join(users.filter(is_superuser=True).values_list('email', flat=True)))
other = [u for u in users.values_list('email', flat=True) if '@' in u and not u.lower().endswith('@' + EMAIL_DOMAIN)]
print('   Adresses hors @' + EMAIL_DOMAIN + ' :', ', '.join(other) or 'aucune')
print('   Comptes de test (mot de passe connu) :', ', '.join(e for e in users.values_list('email', flat=True) if e.split('@')[0][:-1] in ('assistant', 'manager', 'accountant', 'treasury')) or 'aucun')
"@
Invoke-Django $py
if ($LASTEXITCODE -ne 0) { Signaler "lecture de la base impossible" }

if ($Dossiers) {
    Write-Host "`n=== 3. Controle independant du tableau de bord ($($Dossiers -join ', ')) ===" -ForegroundColor Cyan
    foreach ($fichier in "verifier_tableau_de_bord.py", "verifier_tableau_de_bord_suite.py") {
        docker cp (Join-Path $Racine "outils\$fichier") "jetcontractors-backend:/tmp/$fichier" | Out-Null
        $sortie = docker exec -w /app jetcontractors-backend python -W ignore "/tmp/$fichier" /hypersoft_source @Dossiers 2>&1 |
            Where-Object { $_ -notmatch 'Warning|show_deprecation' }
        $sortie | Where-Object { $_ -match '^DIFF|identiques|Dossiers lus' } | ForEach-Object { Write-Host "   $_" }
        $sortie | Out-File (Join-Path $Racine "backups\controle-$($fichier -replace '\.py$', '').txt") -Encoding utf8
        if (-not ($sortie | Where-Object { $_ -match '0 diff' })) { Signaler "$fichier : differences (detail dans backups\)" }
    }
}

if ($ok) { Write-Host "`n[OK] Installation verifiee." -ForegroundColor Green }
else { Write-Host "`n[A VOIR] Points signales ci-dessus." -ForegroundColor Yellow }

exit 0
