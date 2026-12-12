# Joum: Home Assistant bekommt eine FESTE Adresse: http://192.168.200.10 (bleibt nach jedem Neustart/Update gleich).
# Wie: eigener interner Anschluss "Joum-Intern" (Lenovo = 192.168.200.1) + Internet-Weiterleitung (NAT) für die VM.
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/ha-feste-ip.ps1 | iex
# Während das Skript wartet, im VM-Fenster EINEN Befehl eintippen (das Skript zeigt ihn an).
$ErrorActionPreference = "Stop"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
$VmName = "HomeAssistant"; $Sw = "Joum-Intern"; $HostIp = "192.168.200.1"; $VmIp = "192.168.200.10"; $Netz = "192.168.200.0/24"
$Datei = "C:\Joum\HomeAssistant\adresse.txt"
$t = @("=== Joum Home Assistant – feste Adresse $(Get-Date -Format 'dd.MM.yyyy HH:mm') ===")
function Ende { $txt = $script:t -join "`r`n"; try { $txt | Set-Clipboard } catch {}; Write-Host ""; Write-Host $txt; Write-Host ""; Write-Host "Steht in der Zwischenablage – bitte im Claude-Chat einfügen oder abfotografieren." -ForegroundColor Green }
try {
  Import-Module Hyper-V
  if (-not (Get-VM -Name $VmName -ErrorAction SilentlyContinue)) { throw "VM '$VmName' nicht gefunden." }

  # 1. Interner Anschluss
  if (-not (Get-VMSwitch -Name $Sw -ErrorAction SilentlyContinue)) { New-VMSwitch -Name $Sw -SwitchType Internal | Out-Null; Start-Sleep -Seconds 3; $t += "✓ Interner Anschluss '$Sw' angelegt" } else { $t += "✓ Interner Anschluss '$Sw' gibt es schon" }
  $if = Get-NetAdapter | Where-Object { $_.Name -eq "vEthernet ($Sw)" }
  if (-not $if) { throw "Netzwerkkarte 'vEthernet ($Sw)' nicht gefunden." }

  # 2. Feste Adresse für den Lenovo auf diesem Anschluss
  if (-not (Get-NetIPAddress -InterfaceIndex $if.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object IPAddress -eq $HostIp)) {
    Get-NetIPAddress -InterfaceIndex $if.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Remove-NetIPAddress -Confirm:$false -ErrorAction SilentlyContinue
    New-NetIPAddress -InterfaceIndex $if.ifIndex -IPAddress $HostIp -PrefixLength 24 | Out-Null; $t += "✓ Lenovo hat dort die Adresse $HostIp" } else { $t += "✓ Lenovo-Adresse $HostIp vorhanden" }

  # 3. Internet für die VM (NAT)
  if (-not (Get-NetNat -ErrorAction SilentlyContinue | Where-Object InternalIPInterfaceAddressPrefix -eq $Netz)) {
    try { New-NetNat -Name "JoumNAT" -InternalIPInterfaceAddressPrefix $Netz | Out-Null; $t += "✓ Internet-Weiterleitung (NAT) angelegt" }
    catch { $t += "⚠ NAT konnte nicht angelegt werden: $($_.Exception.Message) – Home Assistant läuft trotzdem, nur ohne Internet (für Smart Life nötig) → Foto an Claude" } } else { $t += "✓ Internet-Weiterleitung vorhanden" }

  # 4. VM an den neuen Anschluss
  Get-VMNetworkAdapter -VMName $VmName | Connect-VMNetworkAdapter -SwitchName $Sw
  $t += "✓ VM hängt jetzt an '$Sw'"

  # 5. Alte Adress-Aufgabe nicht mehr nötig, Adresse fest eintragen
  Unregister-ScheduledTask -TaskName "Joum-HA-Adresse" -Confirm:$false -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Path (Split-Path $Datei) -Force | Out-Null
  Set-Content -Path $Datei -Value "http://$VmIp" -Encoding ASCII
  $t += "✓ Adresse fest eingetragen: http://$VmIp (JoumLive nimmt sie automatisch)"

  # 6. In der VM die feste Adresse setzen (geht nur im VM-Fenster)
  $befehl = "network update eth0 --ipv4-method static --ipv4-address $VmIp/24 --ipv4-gateway $HostIp --ipv4-nameserver 1.1.1.1"
  try { $befehl | Set-Clipboard } catch {}
  Start-Process "vmconnect.exe" -ArgumentList "localhost $VmName"
  Write-Host ""
  Write-Host "JETZT im VM-Fenster (öffnet sich gleich, ggf. 'Verbinden' wählen) hinter 'ha >' eintippen und Enter:" -ForegroundColor Yellow
  Write-Host "  $befehl" -ForegroundColor White
  Write-Host "(Steht auch in der Zwischenablage – im VM-Fenster: Menü 'Zwischenablage' → 'Text eingeben')" -ForegroundColor DarkGray
  Write-Host "Ich warte, bis Home Assistant unter http://$VmIp antwortet (bis 10 Minuten) ..." -ForegroundColor Cyan
  $ok = $false
  for ($i = 0; $i -lt 120 -and -not $ok; $i++) { Start-Sleep -Seconds 5; $ok = (Test-NetConnection $VmIp -Port 80 -WarningAction SilentlyContinue).TcpTestSucceeded }
  if ($ok) { $t += "✓ Home Assistant antwortet unter http://$VmIp – bleibt ab jetzt immer gleich"; Start-Process "http://$VmIp" }
  else { $t += "… noch keine Antwort unter http://$VmIp – wurde der Befehl im VM-Fenster eingegeben? Foto vom VM-Fenster an Claude." }
  $t += "Danach: C:\Joum\aktualisieren.cmd"
} catch { $t += "✗ Fehler: $($_.Exception.Message)" }
Ende
