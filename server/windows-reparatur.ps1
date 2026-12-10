# Joum: Windows reparieren, damit das Funktionsupdate (26H2) durchläuft
# Fehler 0x800f0993 / 0x800f0991 / 0x80248007 = beschädigte Windows-Komponenten oder ein hängender Update-Zwischenspeicher.
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/windows-reparatur.ps1 | iex
# Dauer: 20–40 Minuten. Laptop am Strom lassen. Persönliche Dateien und die Joum-Daten werden nicht angefasst.
$ErrorActionPreference = "Continue"
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host ""
  Write-Host "STOPP: Diese PowerShell hat keine Administrator-Rechte – so kann Windows nicht repariert werden." -ForegroundColor Red
  Write-Host "Bitte: Startmenü → 'PowerShell' eintippen → RECHTSKLICK → 'Als Administrator ausführen' → Befehl nochmal einfügen." -ForegroundColor Yellow
  Write-Host "(Im Fenstertitel steht dann 'Administrator: Windows PowerShell' und vorne 'PS C:\WINDOWS\system32>')."
  return
}
$log = Join-Path $env:USERPROFILE "Desktop\joum-windows-reparatur.txt"
function Schritt($t) { Write-Host ""; Write-Host "== $t ==" -ForegroundColor Cyan; Add-Content $log "== $t == $(Get-Date -Format 'HH:mm')" }
"Joum Windows-Reparatur $(Get-Date -Format 'dd.MM.yyyy HH:mm')" | Set-Content $log

Schritt "1/4 Windows-Abbild prüfen und reparieren (DISM, dauert am längsten)"
DISM /Online /Cleanup-Image /RestoreHealth | Tee-Object -FilePath $log -Append | Select-Object -Last 3

Schritt "2/4 Systemdateien prüfen (SFC)"
sfc /scannow | Tee-Object -FilePath $log -Append | Select-Object -Last 4

Schritt "3/4 Update-Zwischenspeicher zurücksetzen"
foreach ($d in "wuauserv", "bits", "cryptsvc", "msiserver") { Stop-Service $d -Force -ErrorAction SilentlyContinue }
$st = Get-Date -Format "yyyyMMdd-HHmm"
if (Test-Path "$env:SystemRoot\SoftwareDistribution") { Rename-Item "$env:SystemRoot\SoftwareDistribution" "SoftwareDistribution.alt-$st" -ErrorAction SilentlyContinue }
if (Test-Path "$env:SystemRoot\System32\catroot2") { Rename-Item "$env:SystemRoot\System32\catroot2" "catroot2.alt-$st" -ErrorAction SilentlyContinue }
foreach ($d in "wuauserv", "bits", "cryptsvc", "msiserver") { Start-Service $d -ErrorAction SilentlyContinue }
Add-Content $log "Update-Zwischenspeicher umbenannt (.alt-$st)"
Write-Host "Erledigt."

Schritt "4/4 Speicherplatz"
$frei = [math]::Round((Get-PSDrive C).Free / 1GB, 1)
Add-Content $log "Freier Platz auf C: $frei GB"
Write-Host "Freier Platz auf C: $frei GB (für 26H2 mindestens 25 GB frei)"

Write-Host ""
Write-Host "Fertig. Bericht liegt auf dem Desktop: joum-windows-reparatur.txt" -ForegroundColor Green
Write-Host "Jetzt: Lenovo neu starten → Einstellungen → Windows Update → 'Nach Updates suchen'."
Get-Content $log | Set-Clipboard
Write-Host "Der Bericht steht auch in der Zwischenablage – bei Problemen im Claude-Chat einfügen."
