# Joum: Programm KOMPLETT NEU aufspielen (JoumHome + WN) – wenn das normale Update nicht mehr geht (z. B. nach Absturz).
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/neu-aufspielen.ps1 | iex
#
# Was passiert:
#   1. Apps kurz anhalten.
#   2. Sicherheitskopie von Daten + .env nach C:\Joum\Sicherung-<Datum> (zur Sicherheit, es wird nichts gelöscht).
#   3. Frische Kopie des Programms von GitHub holen und die alte (evtl. kaputte) Git-Verwaltung ersetzen.
#      Daten (server\data), Zugangsdaten (.env), Fotos und Belege bleiben an ihrem Platz – sie gehören nicht zum Programm.
#   4. Apps neu starten, Version anzeigen.
$ErrorActionPreference = "Continue"
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Write-Host "STOPP: git fehlt. Erst installieren: winget install --id Git.Git -e" -ForegroundColor Red; return }

$stempel = Get-Date -Format "yyyyMMdd-HHmm"
$sich = "C:\Joum\Sicherung-$stempel"
$t = @("=== Joum Neu-Aufspielen $(Get-Date -Format 'dd.MM.yyyy HH:mm') ===")

Write-Host "Apps werden kurz angehalten ..." -ForegroundColor Cyan
foreach ($k in "Joum-jh", "Joum-wn", "Joum-live") { schtasks /End /TN $k 2>$null | Out-Null }
Start-Sleep -Seconds 3

$repos = @(
  @{ Ordner = "C:\Joum\jh"; Url = "https://github.com/gijouma-maker/joumhome-test" },
  @{ Ordner = "C:\Joum\wn"; Url = "https://github.com/gijouma-maker/wn-entruempelung" }
)
foreach ($r in $repos) {
  $o = $r.Ordner; $name = Split-Path $o -Leaf
  $t += "--- $o ---"
  if (-not (Test-Path $o)) { $t += "Ordner fehlt – wird neu angelegt"; New-Item -ItemType Directory -Path $o -Force | Out-Null }

  # 2. Sicherheitskopie (Daten + .env)
  $ziel = Join-Path $sich $name
  New-Item -ItemType Directory -Path $ziel -Force | Out-Null
  if (Test-Path "$o\server\data") { robocopy "$o\server\data" "$ziel\data" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null; $t += "Daten gesichert nach $ziel\data" }
  if (Test-Path "$o\server\.env") { Copy-Item "$o\server\.env" "$ziel\.env" -Force; $t += ".env gesichert" }

  # 3. Frische Kopie holen
  $neu = "C:\Joum\_neu-$name"
  if (Test-Path $neu) { Remove-Item $neu -Recurse -Force -ErrorAction SilentlyContinue }
  Write-Host "Hole $name frisch von GitHub ..." -ForegroundColor Cyan
  $c = git -c safe.directory=* clone --depth 1 --no-checkout $r.Url $neu 2>&1 | Out-String
  if (-not (Test-Path "$neu\.git")) { $t += "✗ Herunterladen fehlgeschlagen: $($c.Trim())"; continue }
  if (Test-Path "$o\.git") { Move-Item "$o\.git" "$ziel\git-alt" -ErrorAction SilentlyContinue; if (Test-Path "$o\.git") { $t += "✗ Alte Git-Verwaltung lässt sich nicht verschieben (Datei offen?) – Lenovo neu starten und nochmal ausführen"; continue } }
  Move-Item "$neu\.git" "$o\.git"
  Remove-Item $neu -Recurse -Force -ErrorAction SilentlyContinue
  Push-Location $o
  $x = git -c safe.directory=* reset --hard HEAD 2>&1 | Out-String
  $jetzt = (git -c safe.directory=* rev-parse --short HEAD 2>$null | Out-String).Trim()
  Pop-Location
  if (Test-Path "$o\server\server.js") { $t += "✓ Neu aufgespielt: Version $jetzt" } else { $t += "✗ Programmdateien fehlen nach dem Aufspielen: $($x.Trim())" }
  if (Test-Path "$o\server\data") { $t += "✓ Daten noch da ($((Get-ChildItem "$o\server\data" -Recurse -File -ErrorAction SilentlyContinue | Measure-Object).Count) Dateien)" }
  if (Test-Path "$o\server\.env") { $t += "✓ .env noch da" } elseif (Test-Path "$ziel\.env") { Copy-Item "$ziel\.env" "$o\server\.env"; $t += "✓ .env zurückkopiert" }
}

# Abhängigkeiten (falls package.json im Server)
foreach ($r in $repos) { if (Test-Path "$($r.Ordner)\server\package.json") { Push-Location "$($r.Ordner)\server"; npm install --omit=dev --no-audit --no-fund 2>&1 | Out-Null; Pop-Location } }

foreach ($k in "Joum-jh", "Joum-wn", "Joum-live") { schtasks /Run /TN $k 2>$null | Out-Null }
$t += "Apps neu gestartet."
$t += "Sicherheitskopie: $sich (kann in ein paar Tagen gelöscht werden)"
$t += "Am Handy: App ganz schließen (aus den letzten Apps wegwischen) und neu öffnen. Mehr → Einstellungen → ganz unten muss 'App-Version' stehen."
$txt = $t -join "`r`n"; try { $txt | Set-Clipboard } catch {}; Write-Host ""; Write-Host $txt
Write-Host ""; Write-Host "Steht in der Zwischenablage – bitte im Claude-Chat einfügen oder abfotografieren." -ForegroundColor Green
