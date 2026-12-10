# Joum: Grafikchip (AMD Radeon 780M) für die eigene KI (Ollama) einschalten
# Grund: Ollama findet den Chip über Vulkan, lässt ihn aber weg ("dropping integrated GPU; to enable, set OLLAMA_IGPU_ENABLE=1").
# Ausführen: PowerShell als Administrator →  irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/grafikchip-an.ps1 | iex
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
Write-Host "Grafikchip für Ollama einschalten ..." -ForegroundColor Cyan
[Environment]::SetEnvironmentVariable("OLLAMA_IGPU_ENABLE", "1", "Machine")
[Environment]::SetEnvironmentVariable("OLLAMA_IGPU_ENABLE", "1", "User")
$env:OLLAMA_IGPU_ENABLE = "1"
Write-Host "Ollama neu starten ..."
Get-Process "ollama app", "ollama" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 3
$app = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama app.exe"
if (Test-Path $app) { Start-Process $app } else { Start-Process ollama -ArgumentList "serve" -WindowStyle Hidden }
Start-Sleep 8
try { ollama ps | Out-Null; Write-Host "Fertig. Ollama läuft wieder." -ForegroundColor Green } catch { Write-Host "Ollama startet noch – im Zweifel den Lenovo einmal neu starten." -ForegroundColor Yellow }
Write-Host "Jetzt in JoumHome: beim Vertrag 'Nochmal lesen' tippen. Im KI-Check sollte danach mehr als 0 % im Grafikchip stehen."
