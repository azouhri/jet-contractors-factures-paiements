# JetControl - adresses IPv4 du serveur, classees, avec l'URL a donner aux equipes
# Appele par acces-reseau.bat :  powershell -File lister-adresses.ps1 -Port 80
param([int]$Port = 80)

$suffixe = if ($Port -eq 80) { "" } else { ":$Port" }
$reseau  = @()

$adresses = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -notlike '127.*' } |
            Sort-Object InterfaceAlias

foreach ($a in $adresses) {
    $ip    = $a.IPAddress
    $carte = $a.InterfaceAlias
    if ($carte.Length -gt 28) { $carte = $carte.Substring(0, 27) + "~" }

    $estVpn = ($a.InterfaceAlias -match 'Tailscale|ZeroTier|WireGuard|OpenVPN|TAP-Windows|NordLynx') -or
              ($ip -match '^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.')   # 100.64.0.0/10, plage Tailscale

    if ($estVpn -and $ip -like '169.254.*') {
        $type = "VPN non connecte : sans usage tant que le VPN n'est pas actif"
    } elseif ($estVpn) {
        $type = "VPN : joignable seulement par les appareils connectes au meme VPN"
    } elseif ($ip -like '169.254.*') {
        $type = "automatique (APIPA) : carte sans reseau, injoignable depuis un portable"
    } elseif ($a.InterfaceAlias -match 'vEthernet|WSL|Docker|Hyper-V|VirtualBox|VMware|Loopback|Default Switch') {
        $type = "virtuelle (Docker/WSL) : interne au serveur, injoignable depuis un portable"
    } else {
        $type = "RESEAU DE L'ENTREPRISE"
        $reseau += $a
    }

    $code = & curl.exe -s -o NUL -w '%{http_code}' --noproxy '*' --max-time 5 "http://$($ip):$Port/health" 2>$null
    $etat = if ($code -eq '200') { 'repond' } else { "ne repond pas ($code)" }

    Write-Host ("  {0,-16} {1,-30} {2,-16} {3}" -f $ip, $carte, $etat, $type)
}

Write-Host ""
Write-Host "  Les adresses 'virtuelle' et 'automatique' repondent ici uniquement parce que le test"
Write-Host "  est lance depuis le serveur lui-meme. Elles ne servent pas aux equipes."
Write-Host ""

if ($reseau.Count -eq 0) {
    Write-Host "  [PROBLEME] Aucune adresse sur le reseau de l'entreprise : verifier le cable ou le Wi-Fi du serveur." -ForegroundColor Red
    return
}

foreach ($r in $reseau) {
    Write-Host ("  URL a donner aux equipes :  http://{0}{1}/" -f $r.IPAddress, $suffixe) -ForegroundColor Green
    if ($r.PrefixOrigin -eq 'Dhcp') {
        Write-Host "  [ATTENTION] Cette adresse est attribuee automatiquement (DHCP) et peut changer" -ForegroundColor Yellow
        Write-Host "              apres un redemarrage du serveur ou du routeur : l'URL cesserait alors de fonctionner."
        Write-Host "              Demander a l'informaticien du client une RESERVATION DHCP pour ce serveur"
        Write-Host ("              (adresse MAC : {0})." -f (Get-NetAdapter -InterfaceIndex $r.InterfaceIndex -ErrorAction SilentlyContinue).MacAddress)
    } else {
        Write-Host "  Adresse fixe : l'URL restera valable."
    }
}
if ($reseau.Count -gt 1) {
    Write-Host ""
    Write-Host "  Plusieurs cartes sont sur un reseau : utiliser celle du reseau ou se trouvent les portables." -ForegroundColor Yellow
}
