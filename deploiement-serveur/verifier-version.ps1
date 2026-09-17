# Verifie que le portable contient exactement ce qui tourne sur le serveur.
#
# 1. Sur le serveur (C:\JetControl) :        .\verifier-version.ps1
#    -> ecrit C:\JetControl\backups\inventaire-serveur.txt (aucun mot de passe dedans)
# 2. Ramener ce fichier sur le portable (transfert de fichiers AnyDesk).
# 3. Sur le portable (JecControl\deploiement-serveur) :
#    .\verifier-version.ps1 -Comparer <chemin\inventaire-serveur.txt>
#    -> liste tout ce qui differe. "Identique" = le portable est la reference exacte du serveur.
#
# Compare : scripts et configuration (docker-compose.yml, nginx, guides...), code Python du
# backend (dans le conteneur / dans JecControl\backend), noms des variables du .env (jamais
# les valeurs).
# Ne compare pas : versions de Python/Postgres/nginx, code compile du frontend, donnees (base,
# media, Hypersoft), reglages Windows, Tailscale, AnyDesk.

param([string]$Comparer)

$exclus = '^(\.env|excute-anydesck\.ps1|inventaire-serveur\.txt)$|^(images|backups|media|logs|archives|outils/__pycache__|hypersoft_[^/]*)/|\.avant-|\.(dump|zip|tar|log)$'

function Get-Fichiers([string]$racine, [string]$prefixe, [string]$filtre) {
    $base = (Resolve-Path $racine).Path.TrimEnd('\') + '\'
    Get-ChildItem $racine -Recurse -File -Filter $filtre | ForEach-Object {
        $rel = $_.FullName.Substring($base.Length).Replace('\', '/')
        if ($rel -notmatch $exclus -and $rel -notmatch '(^|/)(\.venv|venv|env|ENV|__pycache__|build|dist|htmlcov|staticfiles)/') {
            "$prefixe$rel`t" + (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower()
        }
    }
}

function Get-VariablesEnv([string]$fichier) {
    if (-not (Test-Path $fichier)) { return }
    Get-Content $fichier | Where-Object { $_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=' } |
        ForEach-Object { "env/$($Matches[1])`tpresente" } | Sort-Object -Unique
}

if (-not $Comparer) {
    # ---------------- Serveur ----------------
    $racine = $PSScriptRoot
    $lignes = @()
    $lignes += Get-Fichiers $racine "config/" "*"
    $code = docker exec backend sh -c "cd /app && find . -name '*.py' -not -path './.venv/*' -not -path './media/*' -not -path './staticfiles/*' -not -path './hypersoft_*' | sort | xargs sha256sum"
    if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] conteneur backend inaccessible" -ForegroundColor Red; exit 1 }
    $lignes += $code | ForEach-Object { $h, $p = $_ -split '\s+', 2; "code-backend/$($p.Substring(2))`t$h" }
    $lignes += Get-VariablesEnv (Join-Path $racine ".env")
    $sortie = Join-Path $racine "backups\inventaire-serveur.txt"
    New-Item -ItemType Directory -Force (Split-Path $sortie) | Out-Null
    $lignes | Sort-Object | Set-Content $sortie -Encoding UTF8
    Write-Host "[OK] $($lignes.Count) elements -> $sortie" -ForegroundColor Green
    Write-Host "Ramener ce fichier sur le portable (transfert de fichiers AnyDesk)."
    exit 0
}

# ---------------- Portable ----------------
$projet = Split-Path $PSScriptRoot
$usb = Join-Path (Split-Path $projet) "JetControl-USB"
$lignes = @()
$lignes += Get-Fichiers $PSScriptRoot "config/" "*"
$lignes += Get-Fichiers (Join-Path $projet "backend") "code-backend/" "*.py"
$lignes += Get-VariablesEnv (Join-Path $usb ".env")

$serveur = @{}
Get-Content $Comparer -Encoding UTF8 | Where-Object { $_ -match "`t" } | ForEach-Object { $k, $v = $_ -split "`t", 2; $serveur[$k] = $v }
$local = @{}
$lignes | ForEach-Object { $k, $v = $_ -split "`t", 2; $local[$k] = $v }

$ecarts = @()
foreach ($k in (@($serveur.Keys) + @($local.Keys) | Sort-Object -Unique)) {
    if (-not $local.ContainsKey($k)) { $ecarts += "  seulement sur le serveur : $k" }
    elseif (-not $serveur.ContainsKey($k)) { $ecarts += "  seulement sur le portable : $k" }
    elseif ($local[$k] -ne $serveur[$k]) { $ecarts += "  different                : $k" }
}
Write-Host "Elements compares : serveur $($serveur.Count), portable $($local.Count)"
if ($ecarts.Count -eq 0) {
    Write-Host "[OK] Identique : le portable correspond exactement au serveur." -ForegroundColor Green
} else {
    Write-Host "[ECARTS] $($ecarts.Count) difference(s) :" -ForegroundColor Yellow
    $ecarts | ForEach-Object { Write-Host $_ }
}
