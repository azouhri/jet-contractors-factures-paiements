# Copie des dossiers de societe Hypersoft dans C:\JetContractors\hypersoft_source.
#
#   powershell -ExecutionPolicy Bypass -File C:\JetContractors\copier-hypersoft.ps1 -DossierHypersoft "D:\Hypersoft" -Societes CRJETC-24,CRJETC-25,CRJETC-26
#
# Le dossier Hypersoft d'origine est seulement LU (robocopy le lit, n'y ecrit rien, n'y supprime
# rien). L'application ne voit que la copie, et la page Import Hypersoft lit cette copie.
# A relancer avant chaque import pour avoir les ecritures les plus recentes.
#
# -DossierHypersoft : dossier qui contient les dossiers de societe (ou l'un de leurs parents)
# -Societes         : dossiers a copier (defaut CRJETC-24, CRJETC-25, CRJETC-26)
# -Racine           : installation (defaut C:\JetContractors)
# Conseil : faire la copie quand personne ne saisit dans Hypersoft (copie coherente).

param(
    [Parameter(Mandatory = $true)][string]$DossierHypersoft,
    [string[]]$Societes = @("CRJETC-24", "CRJETC-25", "CRJETC-26"),
    [string]$Racine = "C:\JetContractors"
)

$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
function Stop-Err($message) { Write-Host "[ERREUR] $message" -ForegroundColor Red; exit 1 }

# powershell -File passe "A,B" en une seule chaine : on redecoupe
$Societes = @($Societes | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$DossierHypersoft = $DossierHypersoft.TrimEnd('\')
if (-not (Test-Path $DossierHypersoft -PathType Container)) { Stop-Err "dossier Hypersoft introuvable : $DossierHypersoft" }
$cible = [IO.Path]::GetFullPath((Join-Path $Racine "hypersoft_source")).TrimEnd('\')
$a = $cible.ToLower()
$b = [IO.Path]::GetFullPath($DossierHypersoft).TrimEnd('\').ToLower()
# la copie ne doit jamais etre dans le dossier Hypersoft (ni l'inverse)
if ($a -eq $b -or $a.StartsWith($b + '\') -or $b.StartsWith($a + '\')) {
    Stop-Err "la copie ($cible) et le dossier Hypersoft ($DossierHypersoft) ne doivent pas etre l'un dans l'autre"
}
New-Item -ItemType Directory -Force $cible | Out-Null

# dossiers de societe trouves (jusqu'a deux niveaux sous le dossier donne)
$trouves = @{}
foreach ($d in @(Get-Item $DossierHypersoft) + @(Get-ChildItem $DossierHypersoft -Directory -Depth 1 -ErrorAction SilentlyContinue)) {
    if ((Test-Path (Join-Path $d.FullName "MV.FIC")) -and -not $trouves.ContainsKey($d.Name.ToUpper())) {
        $trouves[$d.Name.ToUpper()] = $d.FullName
    }
}
$manquants = $Societes | Where-Object { -not $trouves.ContainsKey($_.ToUpper()) }
if ($manquants) {
    Write-Host "Dossiers de societe vus : $(($trouves.Keys | Sort-Object) -join ', ')"
    Stop-Err "introuvable(s) dans $DossierHypersoft : $($manquants -join ', ')"
}

Write-Host "`n=== Copie de $($Societes -join ', ') vers $cible ===" -ForegroundColor Cyan
foreach ($societe in $Societes) {
    $source = $trouves[$societe.ToUpper()]
    $destination = Join-Path $cible $societe.ToUpper()
    Write-Host "   $source -> $destination"
    # /MIR : la copie devient identique a l'original (seule la copie est modifiee) ; /R /W : fichiers occupes
    robocopy $source $destination /MIR /COPY:DAT /DCOPY:T /R:3 /W:5 /NFL /NDL /NJH /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { Stop-Err "copie de $societe (robocopy $LASTEXITCODE) : un fichier est peut-etre ouvert dans Hypersoft" }
    $mv = Get-Item (Join-Path $destination "MV.FIC")
    $taille = (Get-ChildItem $destination -Recurse -File | Measure-Object Length -Sum).Sum
    Write-Host ("      {0} Mo, ecritures (MV.FIC) modifiees le {1:dd/MM/yyyy HH:mm}" -f [math]::Round($taille / 1MB, 1), $mv.LastWriteTime)
}
$autres = Get-ChildItem $cible -Directory | Where-Object { $_.Name -notin ($Societes | ForEach-Object { $_.ToUpper() }) }
if ($autres) { Write-Host "   Autres copies deja presentes : $(($autres.Name) -join ', ')" }
Write-Host "`n[OK] Copie terminee. Dans l'application : Import Hypersoft, puis saisir le nom du dossier (ex. CRJETC-26)." -ForegroundColor Green

exit 0
