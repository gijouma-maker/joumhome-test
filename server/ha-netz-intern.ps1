# Joum: Home Assistant über den internen Hyper-V-Anschluss verbinden (statt über WLAN).
# Grund: Über WLAN lassen viele Router keine Verbindung zur VM zu – dann erreicht weder der Lenovo noch das Handy Home Assistant.
# Mit dem internen Anschluss ("Default Switch") erreicht der Lenovo die VM immer, und die VM hat trotzdem Internet
# (Smart Life, Home Connect usw. laufen ohnehin über das Internet). Die Oberfläche öffnest du dann am Lenovo.
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/ha-netz-intern.ps1 | iex
$ErrorActionPreference = "Stop"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
$VmName = "HomeAssistant"; $Ordner = "C:\Joum\HomeAssistant"; $Datei = Join-Path $Ordner "adresse.txt"
$t = @("=== Joum Home Assistant – interner Anschluss $(Get-Date -Format 'dd.MM.yyyy HH:mm') ===")
function Ende { $txt = $script:t -join "`r`n"; try { $txt | Set-Clipboard } catch {}; Write-Host ""; Write-Host $txt; Write-Host ""; Write-Host "Steht in der Zwischenablage – bitte im Claude-Chat einfügen oder abfotografieren." -ForegroundColor Green }
try {
  Import-Module Hyper-V
  if (-not (Get-VM -Name $VmName -ErrorAction SilentlyContinue)) { throw "VM '$VmName' nicht gefunden – erst homeassistant-vm.ps1 ausführen." }
  $sw = Get-VMSwitch -Name "Default Switch" -ErrorAction SilentlyContinue
  if (-not $sw) { throw "Der interne Anschluss 'Default Switch' fehlt – Lenovo einmal neu starten und nochmal ausführen." }

  Write-Host "VM wird umgestellt (ca. 1 Minute) ..." -ForegroundColor Cyan
  if ((Get-VM -Name $VmName).State -eq "Running") { Stop-VM -Name $VmName -Force }
  Get-VMNetworkAdapter -VMName $VmName | Connect-VMNetworkAdapter -SwitchName "Default Switch"
  Start-VM -Name $VmName
  $t += "✓ VM hängt jetzt am internen Anschluss (Default Switch)"

  # WLAN-Brücke wieder entfernen – der Lenovo hat dann wieder sein normales WLAN
  if (Get-VMSwitch -Name "Joum-Netz" -ErrorAction SilentlyContinue) {
    Write-Host "WLAN-Brücke wird entfernt – Internet ist ein paar Sekunden weg ..." -ForegroundColor Yellow
    Remove-VMSwitch -Name "Joum-Netz" -Force; Start-Sleep -Seconds 8; $t += "✓ WLAN-Brücke 'Joum-Netz' entfernt" }

  # Adresse herausfinden (die interne Adresse kann sich nach einem Neustart ändern → eine Aufgabe schreibt sie immer neu)
  Write-Host "Warte auf die neue Adresse (bis zu 3 Minuten) ..." -ForegroundColor Cyan
  $ip = $null
  for ($i = 0; $i -lt 36 -and -not $ip; $i++) { Start-Sleep -Seconds 5; $ip = (Get-VMNetworkAdapter -VMName $VmName).IPAddresses | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' } | Select-Object -First 1 }
  if (-not $ip) { throw "Die VM hat noch keine Adresse – in 5 Minuten nochmal ausführen." }
  New-Item -ItemType Directory -Path $Ordner -Force | Out-Null
  Set-Content -Path $Datei -Value "http://$($ip):8123" -Encoding ASCII
  $t += "✓ Adresse: http://$($ip):8123 (gespeichert in $Datei – JoumLive liest sie von dort)"

  # Aufgabe: Adresse nach jedem Start und alle 10 Minuten neu eintragen
  $cmd = "`$ip=(Get-VMNetworkAdapter -VMName '$VmName').IPAddresses | Where-Object { `$_ -match '^\d+\.\d+\.\d+\.\d+$' } | Select-Object -First 1; if(`$ip){ Set-Content -Path '$Datei' -Value ('http://'+`$ip+':8123') -Encoding ASCII }"
  $akt = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -Command `"$cmd`""
  $ausl = @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10)))
  Register-ScheduledTask -TaskName "Joum-HA-Adresse" -Action $akt -Trigger $ausl -User "SYSTEM" -RunLevel Highest -Force | Out-Null
  $t += "✓ Aufgabe 'Joum-HA-Adresse' angelegt (hält die Adresse aktuell)"

  # Test
  Write-Host "Prüfe, ob Home Assistant antwortet ..." -ForegroundColor Cyan
  $ok = $false
  for ($i = 0; $i -lt 24 -and -not $ok; $i++) { try { $r = Invoke-WebRequest "http://$($ip):8123" -UseBasicParsing -TimeoutSec 5; $ok = $r.StatusCode -lt 500 } catch { Start-Sleep -Seconds 5 } }
  if ($ok) { $t += "✓ Home Assistant antwortet"; Start-Process "http://$($ip):8123" } else { $t += "… Home Assistant antwortet noch nicht – in 5–10 Min. im Browser öffnen: http://$($ip):8123" }
  $t += ""
  $t += "In der .env bei HA_URL nichts ändern nötig – JoumLive nimmt die Adresse aus $Datei."
  $t += "Danach: C:\Joum\aktualisieren.cmd (startet die Apps neu)."
} catch { $t += "✗ Fehler: $($_.Exception.Message)" }
Ende
