# Joum: Prüfen, ob die neueste App-Version auf dem Lenovo ist – und sie wenn nötig holen.
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/update-pruefen.ps1 | iex
# Löscht nichts. Eigene Änderungen an Programmdateien werden beiseitegelegt (git stash), Daten und .env bleiben unberührt.
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
$t = @("=== Joum Update-Check $(Get-Date -Format 'dd.MM.yyyy HH:mm') ===")
foreach ($r in "C:\Joum\jh", "C:\Joum\wn") {
  if (-not (Test-Path "$r\.git")) { $t += "$r : kein Git-Ordner gefunden"; continue }
  Push-Location $r
  $t += "--- $r ---"
  $f = git -c safe.directory=* fetch origin 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { $t += "Abrufen von GitHub fehlgeschlagen: $($f.Trim())" }
  $vor = (git -c safe.directory=* rev-parse --short HEAD).Trim()
  $neu = (git -c safe.directory=* rev-parse --short origin/main).Trim()
  $t += "Auf dem Lenovo: $vor   ·   Neueste auf GitHub: $neu"
  $geaendert = git -c safe.directory=* status --porcelain --untracked-files=no | Out-String
  if ($geaendert.Trim()) { $t += "Geänderte Programmdateien auf dem Lenovo:"; $t += $geaendert.Trim() }
  if ($vor -ne $neu) {
    if ($geaendert.Trim()) { $s = git -c safe.directory=* stash push -m "joum-update $(Get-Date -Format yyyyMMdd-HHmm)" 2>&1 | Out-String; $t += "Beiseitegelegt: $($s.Trim())" }
    $m = git -c safe.directory=* merge --ff-only origin/main 2>&1 | Out-String
    $jetzt = (git -c safe.directory=* rev-parse --short HEAD).Trim()
    if ($jetzt -eq $neu) { $t += "✓ Aktualisiert auf $jetzt" } else { $t += "✗ Aktualisieren fehlgeschlagen: $($m.Trim())" }
  } else { $t += "✓ Schon aktuell" }
  Pop-Location
}
foreach ($k in "Joum-jh", "Joum-wn", "Joum-live") { schtasks /End /TN $k 2>$null | Out-Null; schtasks /Run /TN $k 2>$null | Out-Null }
$t += "Apps neu gestartet. Am Handy die App ganz schließen und neu öffnen."
$txt = $t -join "`r`n"; $txt | Set-Clipboard; Write-Host $txt
Write-Host ""; Write-Host "Steht in der Zwischenablage – bei ✗ bitte im Claude-Chat einfügen." -ForegroundColor Green
