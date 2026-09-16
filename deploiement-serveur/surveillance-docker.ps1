# Relance Docker Desktop si quelqu'un l'a quitte.
# Lance toutes les 5 minutes par la tache planifiee creee par installer-surveillance-docker.bat.
# Les conteneurs (restart: always) redemarrent seuls des que Docker est de retour.
#   -Essai : affiche ce qui serait fait, sans rien lancer.
param([switch]$Essai)

$dossier = Split-Path -Parent $MyInvocation.MyCommand.Path
$journal = Join-Path $dossier 'surveillance-docker.log'
$exe     = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'

function Noter($texte) {
    $ligne = '{0:yyyy-MM-dd HH:mm:ss}  {1}' -f (Get-Date), $texte
    if ($Essai) { Write-Output $ligne } else { Add-Content -Path $journal -Value $ligne -Encoding UTF8 }
}

$actif = Get-Process -Name 'Docker Desktop', 'com.docker.backend' -ErrorAction SilentlyContinue
if ($actif) {
    if ($Essai) { Noter "Docker Desktop tourne (processus : $(($actif.Name | Sort-Object -Unique) -join ', ')) : rien a faire." }
    return
}

if (-not (Test-Path $exe)) {
    Noter "ERREUR : Docker Desktop introuvable ($exe)."
    return
}

if ($Essai) {
    Noter "Docker Desktop est arrete : il serait relance ($exe)."
    return
}

Noter 'Docker Desktop etait arrete : relance.'
Start-Process -FilePath $exe
