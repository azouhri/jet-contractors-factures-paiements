# Jet Contractors - verification des prerequis du serveur (Docker / virtualisation)
# Lance par 0-verifier-prerequis.bat

$ErrorActionPreference = 'SilentlyContinue'
function Titre($t) { Write-Host ""; Write-Host "--- $t " -NoNewline; Write-Host ("-" * [Math]::Max(0, 58 - $t.Length)) }
function Ok($m)      { Write-Host "   [OK] $m" -ForegroundColor Green }
function Alerte($m)  { Write-Host "   [!]  $m" -ForegroundColor Yellow }
function Probleme($m){ Write-Host "   [PROBLEME] $m" -ForegroundColor Red }

Write-Host "============================================================"
Write-Host " Jet Contractors - Verification des prerequis du serveur"
Write-Host "============================================================"

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
         ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Alerte "Script lance sans droits administrateur : certaines verifications seront ignorees." }

$os  = Get-CimInstance Win32_OperatingSystem
$cs  = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$bloquant = $false

Titre "Systeme"
Write-Host "   $($os.Caption) (build $($os.BuildNumber))"
Write-Host "   Materiel : $($cs.Manufacturer) $($cs.Model)"
Write-Host "   Processeur : $($cpu.Name)"
if ($os.Caption -match 'Server') {
    Alerte "Windows Server : Docker Desktop n'y est pas officiellement supporte."
    Write-Host "        Options : installer Docker Engine (Mirantis) avec WSL2 (Server 2022+),"
    Write-Host "        ou heberger l'application sur une machine Linux (docker + docker compose)."
}

Titre "Machine physique ou virtuelle"
$vm = $cs.Manufacturer -match 'VMware|innotek|QEMU|Xen|Parallels|Amazon|Google' -or
      $cs.Model -match 'Virtual|VMware|KVM|OpenStack'
if ($vm) {
    Alerte "Ce serveur est une MACHINE VIRTUELLE ($($cs.Manufacturer) $($cs.Model))."
    Write-Host "        Docker a besoin de la virtualisation imbriquee, a activer sur l'hyperviseur :"
    Write-Host "        - VMware ESXi/Workstation : cocher 'Expose hardware assisted virtualization to the guest OS'"
    Write-Host "        - Hyper-V (sur l'hote)    : Set-VMProcessor -VMName <nom> -ExposeVirtualizationExtensions `$true"
    Write-Host "        - Proxmox / KVM           : type de CPU = 'host'"
    Write-Host "        (VM eteinte pendant la modification)"
} else {
    Write-Host "   Serveur physique probable."
}

Titre "Virtualisation"
if ($cs.HypervisorPresent) {
    Ok "Un hyperviseur est actif : la virtualisation fonctionne."
} elseif ($cpu.VirtualizationFirmwareEnabled) {
    Ok "Virtualisation activee dans le BIOS, hyperviseur Windows pas encore demarre."
} else {
    $bloquant = $true
    Probleme "Virtualisation NON disponible : c'est la cause de 'Virtualization support not detected'."
    if ($vm) {
        Write-Host "        -> Activer la virtualisation imbriquee sur l'hyperviseur (voir ci-dessus)."
    } else {
        Write-Host "        -> Redemarrer, entrer dans le BIOS/UEFI (F2, F10, Suppr selon la marque) et activer :"
        Write-Host "           Intel : 'Intel Virtualization Technology' / 'VT-x'"
        Write-Host "           AMD   : 'SVM Mode' / 'AMD-V'"
    }
}
if ($admin) {
    $bcd = (bcdedit /enum '{current}' | Select-String 'hypervisorlaunchtype')
    if ($bcd) {
        Write-Host "   Demarrage hyperviseur Windows : $($bcd.ToString().Trim())"
        if ($bcd -match 'Off') {
            $bloquant = $true
            Probleme "hypervisorlaunchtype = Off. Corriger : bcdedit /set hypervisorlaunchtype auto  puis redemarrer."
        }
    }
} else { Write-Host "   (hypervisorlaunchtype : necessite les droits administrateur)" }

Titre "Fonctionnalites Windows requises"
if ($admin) {
    foreach ($f in 'VirtualMachinePlatform','Microsoft-Windows-Subsystem-Linux','Microsoft-Hyper-V-All','HypervisorPlatform') {
        $etat = (Get-WindowsOptionalFeature -Online -FeatureName $f).State
        if (-not $etat) { $etat = 'absente' }
        $manquant = ($etat -ne 'Enabled' -and $f -in @('VirtualMachinePlatform','Microsoft-Windows-Subsystem-Linux'))
        if ($manquant) { Probleme "$f : $etat" } else { Write-Host "   $f : $etat" }
        if ($manquant) { $bloquant = $true }
    }
    Write-Host "   Pour activer les deux fonctionnalites necessaires a Docker (WSL2) :"
    Write-Host "     dism /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart"
    Write-Host "     dism /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart"
    Write-Host "     puis redemarrer, puis :  wsl --install  et  wsl --set-default-version 2"
} else { Write-Host "   (necessite les droits administrateur)" }

Titre "WSL"
$wsl = (wsl --status 2>&1 | Out-String) -replace "`0", ""
if ($LASTEXITCODE -ne 0 -or -not $wsl.Trim()) {
    Alerte "WSL absent ou non demarre. Installer avec :  wsl --install   (administrateur, puis redemarrer)."
} else {
    Write-Host ("   " + ($wsl.Trim() -replace "`r?`n", "`r`n   "))
}

Titre "Docker"
$dv = (docker version --format "client {{.Client.Version}} / serveur {{.Server.Version}}" 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -eq 0 -and $dv -notmatch 'error|cannot') {
    Ok "Docker fonctionne : $dv"
} else {
    Probleme "Docker ne repond pas. Lancer Docker Desktop et attendre l'icone verte."
    if ($dv) { Write-Host "        Detail : $($dv -split "`n" | Select-Object -First 1)" }
}

Titre "Ressources"
$ramGo    = [Math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
$disqueGo = [Math]::Round((Get-PSDrive C).Free / 1GB, 1)
Write-Host "   Memoire : $ramGo Go (8 Go recommandes, 4 Go minimum)"
Write-Host "   Espace libre sur C: : $disqueGo Go (10 Go minimum)"
if ($ramGo -lt 4)    { Alerte "Memoire insuffisante." }
if ($disqueGo -lt 10){ Alerte "Espace disque insuffisant." }

Write-Host ""
Write-Host "============================================================"
if ($bloquant) {
    Write-Host " RESULTAT : corriger les points [PROBLEME] avant d'installer." -ForegroundColor Red
    Write-Host " Detail et solutions : INSTALLATION_NEUVE.md, section Problemes."
} else {
    Write-Host " RESULTAT : prerequis OK, lancer 1-sauvegarder-ancienne-installation.ps1 (ou 3-installer.ps1 sur un serveur neuf)" -ForegroundColor Green
}
Write-Host "============================================================"
