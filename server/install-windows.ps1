# JoumHome + WN – Heim-Server auf einem Windows-Laptop einrichten (kostenlos)
# So starten: Windows-Taste → "PowerShell" → Rechtsklick "Als Administrator ausführen" → diese Zeile einfügen:
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/install-windows.ps1 | iex
# Das Skript kann man jederzeit noch einmal ausführen (holt dann die neueste Version).

$ErrorActionPreference = "Stop"
$Basis = "C:\Joum"
$Apps = @(
  @{ Kurz = "jh"; Name = "JoumHome";        Repo = "https://github.com/gijouma-maker/joumhome-test.git";    Port = 8081; Https = 443;  Pfad = "/" },
  @{ Kurz = "wn"; Name = "WN Entruempelung"; Repo = "https://github.com/gijouma-maker/wn-entruempelung.git"; Port = 8080; Https = 8443; Pfad = "/team/" }
)

function Schritt($t) { Write-Host ""; Write-Host "== $t ==" -ForegroundColor Cyan }
function Hat($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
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
ollama pull qwen3-vl:8b
ollama pull deepseek-ocr

Schritt "3/6 Apps von GitHub holen"
New-Item -ItemType Directory -Force -Path $Basis | Out-Null
foreach ($a in $Apps) {
  $ziel = Join-Path $Basis $a.Kurz
  if (Test-Path (Join-Path $ziel ".git")) { git -C $ziel pull --ff-only } else { git clone --depth 1 $a.Repo $ziel }
  $env_ = Join-Path $ziel "server\.env"
  if (-not (Test-Path $env_)) {
    $code = -join ((48..57) + (65..90) | Get-Random -Count 8 | ForEach-Object { [char]$_ })
    @(
      "WN_KI=lokal",
      "WN_OLLAMA_MODELL=qwen3-vl:8b",
      "WN_OCR_MODELL=deepseek-ocr",
      "WN_SETUP_CODE=$code",
      "PORT=$($a.Port)",
      "HOST=127.0.0.1"
    ) | Set-Content -Encoding ASCII $env_
    $a.Code = $code
  } else {
    $a.Code = ((Get-Content $env_ | Where-Object { $_ -like "WN_SETUP_CODE=*" }) -replace "WN_SETUP_CODE=", "")
  }
}

Schritt "4/6 Autostart einrichten (Apps starten bei jeder Anmeldung von selbst und nach Absturz neu)"
foreach ($a in $Apps) {
  $ziel = Join-Path $Basis $a.Kurz
  $start = Join-Path $Basis "$($a.Kurz)-start.ps1"
  @(
    "Set-Location '$ziel\server'",
    "while (`$true) {",
    "  node --no-warnings server.js *>> '$Basis\$($a.Kurz).log'",
    "  Start-Sleep 3",
    "}"
  ) | Set-Content -Encoding UTF8 $start
  $aktion = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$start`""
  $ausloeser = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $einst = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName "Joum-$($a.Kurz)" -Action $aktion -Trigger $ausloeser -Settings $einst -Force | Out-Null
  Stop-ScheduledTask -TaskName "Joum-$($a.Kurz)" -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName "Joum-$($a.Kurz)"
}
# Update-Befehl: Doppelklick auf C:\Joum\aktualisieren.cmd
@(
  "@echo off",
  "for %%a in (jh wn) do git -C C:\Joum\%%a pull --ff-only",
  "schtasks /End /TN Joum-jh & schtasks /Run /TN Joum-jh",
  "schtasks /End /TN Joum-wn & schtasks /Run /TN Joum-wn",
  "echo Fertig aktualisiert. & pause"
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
Write-Host " Danach unter 'Zugänge' den Master-Zugang anlegen (JoumHome)."
Write-Host " Neue Version holen:  Doppelklick auf C:\Joum\aktualisieren.cmd"
Write-Host " Fragt Tailscale oben nach einer Freigabe für Funnel: den Link öffnen, bestätigen, Skript noch einmal starten."
Write-Host "==============================================================" -ForegroundColor Green
