# JoumHome + WN – Heim-Server auf einem Windows-Laptop einrichten (kostenlos)
# So starten: Windows-Taste → "PowerShell" → Rechtsklick "Als Administrator ausführen" → diese Zeile einfügen:
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/install-windows.ps1 | iex
# Das Skript kann man jederzeit noch einmal ausführen (holt dann die neueste Version).

$ErrorActionPreference = "Stop"
$Basis = "C:\Joum"
$Apps = @(
  @{ Kurz = "jh"; Name = "JoumHome";        Repo = "https://github.com/gijouma-maker/joumhome-test.git";    Port = 8081; Https = 443;  Pfad = "/" },
  @{ Kurz = "wn"; Name = "WN Entruempelung"; Repo = "https://github.com/gijouma-maker/wn-entruempelung.git"; Port = 8080; Https = 8443; Pfad = "/team/" },
  @{ Kurz = "live"; Name = "JoumLive";      Repo = "";  Port = 8082; Https = 10000; Pfad = "/"; Code_ = "jh" } # nutzt den JoumHome-Ordner, eigene Daten
)

function Schritt($t) { Write-Host ""; Write-Host "== $t ==" -ForegroundColor Cyan }
function Hat($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function SetzeEnv($datei, $key, $wert) {
  $z = @(Get-Content $datei | Where-Object { $_ -notlike "$key=*" }); $z += "$key=$wert"; $z | Set-Content -Encoding ASCII $datei
}
function PfadNeu { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }
function Installiere($id, $cmd) {
  if (Hat $cmd) { Write-Host "$cmd ist schon da." ; return }
  Write-Host "Installiere $id ..."
  winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements | Out-Host
  PfadNeu
  if (-not (Hat $cmd)) { throw "$id konnte nicht installiert werden. Bitte PowerShell schließen, neu als Administrator öffnen und die Zeile noch einmal einfügen." }
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw "Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen." }
if (-not (Hat winget)) { throw "winget fehlt. Bitte im Microsoft Store 'App-Installer' installieren und dann noch einmal starten." }

Schritt "1/6 Programme installieren (Node, Git, Ollama, Tailscale)"
Installiere "OpenJS.NodeJS.LTS" "node"
Installiere "Git.Git" "git"
Installiere "Ollama.Ollama" "ollama"
Installiere "Tailscale.Tailscale" "tailscale"
$nv = [int]((node -v).TrimStart("v").Split(".")[0])
if ($nv -lt 22) { throw "Node $nv ist zu alt (mind. 22). Bitte: winget upgrade OpenJS.NodeJS.LTS" }

Schritt "2/6 Eigene KI laden (Qwen3-VL + DeepSeek-OCR, zusammen ca. 13 GB – dauert etwas)"
try { ollama list | Out-Null } catch { Start-Process ollama -ArgumentList "serve" -WindowStyle Hidden; Start-Sleep 5 }
ollama pull qwen3-vl:4b-instruct
ollama pull deepseek-ocr
[Environment]::SetEnvironmentVariable("OLLAMA_IGPU_ENABLE", "1", "Machine") # AMD-Grafikchip im Laptop mitrechnen lassen (Ollama lässt ihn sonst weg)
ollama pull qwen3:4b

Schritt "Externe Festplatte / USB-Stick für die Sicherung"
Get-Volume | Where-Object { $_.DriveLetter -and $_.DriveType -eq "Removable" -or ($_.DriveLetter -and $_.DriveLetter -ne "C" -and $_.DriveType -eq "Fixed") } |
  ForEach-Object { Write-Host (" {0}:  {1}  ({2:N0} GB frei)" -f $_.DriveLetter, $_.FileSystemLabel, ($_.SizeRemaining / 1GB)) }
$lw = (Read-Host "Laufwerksbuchstabe der externen Festplatte (z. B. E) – leer lassen, wenn keine").Trim().TrimEnd(":").ToUpper()
$Kopie = ""
if ($lw -match "^[A-Z]$") {
  if (Test-Path "${lw}:\") { $Kopie = "${lw}:\Joum-Sicherung"; New-Item -ItemType Directory -Force -Path $Kopie | Out-Null; Write-Host "Sicherungen gehen zusätzlich auf $Kopie" }
  else { Write-Host "Laufwerk ${lw}: nicht gefunden – Sicherung erstmal nur auf dem Laptop." -ForegroundColor Yellow }
}

Schritt "3/6 Apps von GitHub holen"
New-Item -ItemType Directory -Force -Path $Basis | Out-Null
foreach ($a in $Apps) {
  if (-not $a.Repo) {
    $codeDatei = Join-Path $Basis "$($a.Kurz)-code.txt"
    if (-not (Test-Path $codeDatei)) { -join ((48..57) + (65..90) | Get-Random -Count 8 | ForEach-Object { [char]$_ }) | Set-Content -Encoding ASCII $codeDatei }
    $a.Code = (Get-Content $codeDatei | Select-Object -First 1).Trim()
    continue
  }
  $ziel = Join-Path $Basis $a.Kurz
  if (Test-Path (Join-Path $ziel ".git")) { git -C $ziel pull --ff-only } else { git clone --depth 1 $a.Repo $ziel }
  $env_ = Join-Path $ziel "server\.env"
  if (-not (Test-Path $env_)) {
    $code = -join ((48..57) + (65..90) | Get-Random -Count 8 | ForEach-Object { [char]$_ })
    @(
      "WN_KI=lokal",
      "WN_OLLAMA_MODELL=qwen3-vl:4b-instruct",
      "WN_OCR_MODELL=deepseek-ocr",
      "WN_TEXT_MODELL=qwen3:4b",
      "WN_SETUP_CODE=$code",
      "PORT=$($a.Port)",
      "HOST=127.0.0.1"
    ) | Set-Content -Encoding ASCII $env_
    $a.Code = $code
  } else {
    $a.Code = ((Get-Content $env_ | Where-Object { $_ -like "WN_SETUP_CODE=*" }) -replace "WN_SETUP_CODE=", "")
  }
  # Sicherung: jede Stunde, 30 Tage, zusätzlich gespiegelt auf die externe Festplatte
  SetzeEnv $env_ "WN_SICHERUNG_ZEITEN" ((0..23) -join ",")
  if ($Kopie) { SetzeEnv $env_ "WN_SICHERUNG_KOPIE" (Join-Path $Kopie $a.Kurz) }
}

Schritt "4/6 Autostart einrichten (Apps starten bei jeder Anmeldung von selbst und nach Absturz neu)"
foreach ($a in $Apps) {
  $ziel = Join-Path $Basis $a.Kurz
  $extra = @()
  if (-not $a.Repo) { # JoumLive: Programm aus dem JoumHome-Ordner, eigene Datenbank, eigene Zugänge
    $ziel = Join-Path $Basis $a.Code_
    $extra = @(
      "`$env:WN_APP = 'app-live.json'", "`$env:WN_WEB = '..\live'", "`$env:WN_DATEN = '$Basis\live-daten'",
      "`$env:WN_KI = 'aus'", "`$env:PORT = '$($a.Port)'", "`$env:WN_SETUP_CODE = '$($a.Code)'",
      "`$env:WN_SICHERUNG_ZEITEN = '$((0..23) -join ",")'"
    )
    if ($Kopie) { $extra += "`$env:WN_SICHERUNG_KOPIE = '$(Join-Path $Kopie $a.Kurz)'" }
  }
  $start = Join-Path $Basis "$($a.Kurz)-start.ps1"
  $kurz = $a.Kurz; $port = $a.Port
  @(
    "# Startet $($a.Name) unsichtbar und genau einmal (alte Läufe werden vorher beendet)",
    "Get-CimInstance Win32_Process -Filter `"Name='powershell.exe'`" | Where-Object { `$_.CommandLine -like '*$kurz-start.ps1*' -and `$_.ProcessId -ne `$PID } | ForEach-Object { Stop-Process -Id `$_.ProcessId -Force -ErrorAction SilentlyContinue }",
    "Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id `$_.OwningProcess -Force -ErrorAction SilentlyContinue }",
    "Start-Sleep 2"
  ) + @($extra) + @(
    "Set-Location '$ziel\server'",
    "while (`$true) {",
    "  try { node --no-warnings server.js *>> '$Basis\$kurz.log' } catch {}",
    "  Start-Sleep 3",
    "}"
  ) | Set-Content -Encoding UTF8 $start
  # Unsichtbar starten (auch wenn Windows Terminal Standard ist): über ein kleines VBS
  $vbs = Join-Path $Basis "$kurz-start.vbs"
  "CreateObject(""WScript.Shell"").Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -File """"$start"""""", 0, False" | Set-Content -Encoding ASCII $vbs
  $aktion = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""
  $ausloeser = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $einst = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName "Joum-$kurz" -Action $aktion -Trigger $ausloeser -Settings $einst -Force | Out-Null
  Start-ScheduledTask -TaskName "Joum-$kurz"
}
# Update-Befehl: Doppelklick auf C:\Joum\aktualisieren.cmd (holt neue Version und startet alle Apps sauber neu)
@(
  "@echo off",
  "echo Neue Version wird geholt ...",
  "for %%R in (C:\Joum\jh C:\Joum\wn) do (git -c safe.directory=* -C %%R pull --ff-only || (echo Lokale Aenderungen werden gesichert ... & git -c safe.directory=* -C %%R stash push -m Aktualisieren & git -c safe.directory=* -C %%R pull --ff-only))",
  "echo Apps werden neu gestartet ...",
  "for %%T in (Joum-jh Joum-wn Joum-live) do (schtasks /End /TN %%T >nul 2>&1 & schtasks /Run /TN %%T >nul 2>&1)",
  "echo.",
  "echo Fertig aktualisiert. Dieses Fenster kann geschlossen werden.",
  "pause"
) | Set-Content -Encoding ASCII (Join-Path $Basis "aktualisieren.cmd")

Schritt "5/6 Energie: am Strom nicht schlafen, Deckel zu = nichts tun"
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
powercfg /setactive SCHEME_CURRENT

Schritt "6/6 Von überall erreichbar machen (Tailscale Funnel, kostenlos)"
Write-Host "Gleich öffnet sich der Browser: bei Tailscale anmelden (z. B. mit Google). Danach hier weiter."
tailscale up
foreach ($a in $Apps) {
  Write-Host "Freigabe $($a.Name) ..."
  tailscale funnel --bg --https=$($a.Https) $($a.Port)
}
$name = ""
try { $name = ((tailscale status --json | ConvertFrom-Json).Self.DNSName).TrimEnd(".") } catch {}

Start-Sleep 3
Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host " Fertig! Der Laptop ist jetzt dein Server." -ForegroundColor Green
foreach ($a in $Apps) {
  $port = if ($a.Https -eq 443) { "" } else { ":" + $a.Https }
  Write-Host (" {0,-17} https://{1}{2}{3}   (auf diesem Laptop: http://localhost:{4}{3})" -f $a.Name, $name, $port, $a.Pfad, $a.Port)
  Write-Host ("                   Einrichtungs-Code: {0}" -f $a.Code)
}
Write-Host " Beim ersten Öffnen jeder App den Chef-/Vermieter-Zugang anlegen."
Write-Host " JoumHome: danach unter 'Zugänge' den Master-Zugang anlegen."
Write-Host " JoumLive: der erste Zugang ist der Master; danach unter 'Zugänge' dich und deine Frau als 'Familie' anlegen."
Write-Host " Daten (Belege, Fotos, Datenbank) liegen NUR hier: $Basis\jh\server\data, $Basis\wn\server\data, $Basis\live-daten"
if ($Kopie) { Write-Host " Stündliche Sicherung zusätzlich auf: $Kopie" } else { Write-Host " Externe Festplatte später: Skript noch einmal starten und Laufwerk angeben." }
Write-Host " Neue Version holen:  Doppelklick auf C:\Joum\aktualisieren.cmd"
Write-Host " Fragt Tailscale oben nach einer Freigabe für Funnel: den Link öffnen, bestätigen, Skript noch einmal starten."
Write-Host "==============================================================" -ForegroundColor Green
