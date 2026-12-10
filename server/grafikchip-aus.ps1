# Joum: Grafikchip für Ollama wieder ausschalten (falls der Lenovo damit abstürzt)
# Ausführen: PowerShell als Administrator →  irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/grafikchip-aus.ps1 | iex
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
[Environment]::SetEnvironmentVariable("OLLAMA_IGPU_ENABLE", $null, "Machine")
[Environment]::SetEnvironmentVariable("OLLAMA_IGPU_ENABLE", $null, "User")
Remove-Item Env:OLLAMA_IGPU_ENABLE -ErrorAction SilentlyContinue
Get-Process "ollama app", "ollama" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 3
$app = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama app.exe"
if (Test-Path $app) { Start-Process $app } else { Start-Process ollama -ArgumentList "serve" -WindowStyle Hidden }
Write-Host "Grafikchip für Ollama ist wieder aus. Ollama läuft nur auf dem Prozessor." -ForegroundColor Green
