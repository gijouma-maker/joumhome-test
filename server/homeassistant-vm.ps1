# Joum: Home Assistant als virtuelle Maschine auf dem Lenovo (Windows 11 Pro, Hyper-V) – kostenlos.
# Home Assistant verbindet die echten Geräte (Smart Life/Tuya, Home Connect, Kameras …) mit JoumLive.
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/homeassistant-vm.ps1 | iex
# Einmal ausführen. Muss Windows dabei neu starten (Hyper-V einschalten), danach dieselbe Zeile nochmal ausführen.
# Es wird nichts gekauft und nichts gelöscht. Die VM bekommt 4 GB RAM und 2 Kerne (von 64 GB / 8 Kernen).
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
$Ordner = "C:\Joum\HomeAssistant"
$VmName = "HomeAssistant"
$SwitchName = "Joum-Netz"
$t = @("=== Joum Home Assistant VM $(Get-Date -Format 'dd.MM.yyyy HH:mm') ===")
function Ende { $txt = $script:t -join "`r`n"; try { $txt | Set-Clipboard } catch {}; Write-Host ""; Write-Host $txt; Write-Host ""; Write-Host "Steht in der Zwischenablage – bitte im Claude-Chat einfügen oder abfotografieren." -ForegroundColor Green }

try {
  # 1. Hyper-V eingeschaltet?
  $hv = Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All
  if ($hv.State -ne "Enabled") {
    Write-Host "Hyper-V wird eingeschaltet (kostenlos, gehört zu Windows 11 Pro) ..." -ForegroundColor Cyan
    $r = Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All -NoRestart
    $t += "✓ Hyper-V eingeschaltet."
    $t += "→ JETZT den Lenovo NEU STARTEN und danach dieselbe Zeile nochmal ausführen."
    Ende; return
  }
  $t += "✓ Hyper-V ist an"
  Import-Module Hyper-V

  # 2. Schon da?
  $vm = Get-VM -Name $VmName -ErrorAction SilentlyContinue
  if (-not $vm) {
    # 3. Neueste Home-Assistant-Version holen (offizielles Abbild für Hyper-V)
    New-Item -ItemType Directory -Path $Ordner -Force | Out-Null
    # Welche Version? Zuerst die offiziell als „stabil“ freigegebene, sonst die neueste Veröffentlichung mit Hyper-V-Datei
    $kandidaten = @()
    try { $sj = Invoke-RestMethod "https://version.home-assistant.io/stable.json"; $sv = $sj.hassos.ova; if (-not $sv) { $sv = ($sj.hassos.PSObject.Properties | Select-Object -First 1).Value }; if ($sv) { $kandidaten += @{ v = "$sv"; url = "https://github.com/home-assistant/operating-system/releases/download/$sv/haos_ova-$sv.vhdx.zip" } } } catch {}
    try {
      $rels = Invoke-RestMethod "https://api.github.com/repos/home-assistant/operating-system/releases?per_page=15" -Headers @{ "User-Agent" = "Joum" }
      foreach ($r in $rels) { if ($r.prerelease -or $r.draft) { continue }; $a = $r.assets | Where-Object { $_.name -match '^haos_ova-.*\.vhdx\.zip$' } | Select-Object -First 1; if ($a) { $kandidaten += @{ v = $r.tag_name; url = $a.browser_download_url } } }
    } catch {}
    if (-not $kandidaten.Count) { throw "Keine Home-Assistant-Datei für Hyper-V gefunden (Internet?)." }
    $v = $null; $vhdx = $null
    foreach ($k in $kandidaten) {
      $ziel = Join-Path $Ordner "haos_ova-$($k.v).vhdx"
      if (Test-Path $ziel) { $v = $k.v; $vhdx = $ziel; break }
      $zip = "$ziel.zip"
      Write-Host "Lade Home Assistant $($k.v) herunter (ca. 500 MB) ..." -ForegroundColor Cyan
      try { Invoke-WebRequest $k.url -OutFile $zip -UseBasicParsing } catch { Write-Host "  $($k.v) nicht verfügbar – nächster Versuch" -ForegroundColor Yellow; Remove-Item $zip -Force -ErrorAction SilentlyContinue; continue }
      Expand-Archive $zip -DestinationPath $Ordner -Force
      Remove-Item $zip -Force
      $gef = Get-ChildItem $Ordner -Filter "*.vhdx" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($gef -and $gef.FullName -ne $ziel) { Move-Item $gef.FullName $ziel -Force }
      $v = $k.v; $vhdx = $ziel; break
    }
    if (-not $vhdx) { throw "Download von Home Assistant hat nicht geklappt (alle Versionen probiert)." }
    $t += "✓ Home Assistant $v heruntergeladen"

    # 4. Netzwerk: eigener Schalter, damit Home Assistant die Geräte im WLAN/LAN findet
    $sw = Get-VMSwitch -Name $SwitchName -ErrorAction SilentlyContinue
    if (-not $sw) {
      $ad = Get-NetAdapter -Physical | Where-Object Status -eq "Up" | Sort-Object @{ Expression = { if ($_.MediaType -eq "802.3") { 0 } else { 1 } } } | Select-Object -First 1
      if (-not $ad) { throw "Kein aktiver Netzwerkanschluss gefunden (WLAN oder Kabel einschalten)." }
      Write-Host "Netzwerk-Schalter wird angelegt – das Internet ist dabei ein paar Sekunden weg ..." -ForegroundColor Yellow
      New-VMSwitch -Name $SwitchName -NetAdapterName $ad.Name -AllowManagementOS $true | Out-Null
      $t += "✓ Netzwerk-Schalter über '$($ad.Name)' angelegt"
      Start-Sleep -Seconds 8
    }

    # 5. VM anlegen
    $vm = New-VM -Name $VmName -Generation 2 -MemoryStartupBytes 4GB -VHDPath $vhdx -SwitchName $SwitchName -Path $Ordner
    Set-VMFirmware -VMName $VmName -EnableSecureBoot Off
    Set-VMProcessor -VMName $VmName -Count 2
    Set-VMMemory -VMName $VmName -DynamicMemoryEnabled $false
    Set-VM -Name $VmName -AutomaticStartAction Start -AutomaticStartDelay 30 -AutomaticStopAction ShutDown -CheckpointType Disabled
    $t += "✓ VM '$VmName' angelegt (4 GB RAM, 2 Kerne, startet mit Windows)"
  } else { $t += "✓ VM '$VmName' gibt es schon" }

  # 6. Starten
  if ((Get-VM -Name $VmName).State -ne "Running") { Start-VM -Name $VmName; $t += "✓ VM gestartet" } else { $t += "✓ VM läuft" }

  # 7. Adresse herausfinden (Home Assistant braucht beim ersten Start 3–10 Minuten)
  Write-Host "Warte auf Home Assistant (bis zu 3 Minuten) ..." -ForegroundColor Cyan
  $ip = $null
  for ($i = 0; $i -lt 36 -and -not $ip; $i++) { Start-Sleep -Seconds 5; $ip = (Get-VMNetworkAdapter -VMName $VmName).IPAddresses | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' } | Select-Object -First 1 }
  if ($ip) { $t += "Adresse: http://$($ip):8123" } else { $t += "Adresse noch unbekannt – später versuchen: http://homeassistant.local:8123" }
  $t += ""
  $t += "NÄCHSTER SCHRITT: Am Lenovo im Browser die Adresse oben öffnen (beim ersten Mal 5–10 Min. 'Preparing' abwarten),"
  $t += "Konto anlegen (Benutzername + Passwort gut merken), Zuhause eintragen. Dann Claude Bescheid geben → JoumLive wird verbunden."
}
catch { $t += "✗ Fehler: $($_.Exception.Message)" }
Ende
