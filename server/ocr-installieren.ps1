# Joum-OCR installieren: kostenlose, schnelle Texterkennung für Belege direkt auf dem Lenovo (Open Source, RapidOCR/PaddleOCR)
# Nichts verlässt den Rechner, keine Kosten, kein Konto.
# Ausführen: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/ocr-installieren.ps1 | iex
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host "STOPP: Bitte PowerShell mit Rechtsklick 'Als Administrator ausführen' öffnen und den Befehl nochmal einfügen." -ForegroundColor Red; return }
$ErrorActionPreference = "Continue"
function Schritt($t) { Write-Host ""; Write-Host "== $t ==" -ForegroundColor Cyan }

Schritt "1/4 Python prüfen / installieren"
$py = Join-Path $env:ProgramFiles "Python312\python.exe"
if (-not (Test-Path $py)) {
  Write-Host "Python 3.12 wird installiert (einmalig, ca. 1–2 Minuten) ..."
  winget install -e --id Python.Python.3.12 --scope machine --silent --accept-package-agreements --accept-source-agreements | Out-Null
}
if (-not (Test-Path $py)) { Write-Host "Python konnte nicht installiert werden. Bitte Foto von diesem Fenster an Claude schicken." -ForegroundColor Red; return }
$pyw = Join-Path $env:ProgramFiles "Python312\pythonw.exe"
& $py --version

Schritt "2/4 Texterkennung (RapidOCR) installieren"
& $py -m pip install --upgrade pip --quiet
& $py -m pip install --upgrade rapidocr onnxruntime --quiet
& $py -c "import rapidocr, onnxruntime; print('RapidOCR bereit')"

Schritt "3/4 Dienst einrichten (startet automatisch mit Windows)"
$skript = "C:\Joum\jh\server\joum-ocr.py"   # liegt im JoumHome-Ordner und wird mit jedem Update aktuell gehalten
if (-not (Test-Path $skript)) {
  New-Item -ItemType Directory -Force "C:\Joum\ocr" | Out-Null
  $skript = "C:\Joum\ocr\joum-ocr.py"
  Invoke-WebRequest "https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/joum-ocr.py" -OutFile $skript -UseBasicParsing
}
$aktion = New-ScheduledTaskAction -Execute $pyw -Argument "`"$skript`""
$ausloeser = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$einst = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "Joum-OCR" -Action $aktion -Trigger $ausloeser -Settings $einst -Force | Out-Null
schtasks /End /TN Joum-OCR 2>$null | Out-Null
schtasks /Run /TN Joum-OCR | Out-Null

Schritt "4/4 Test"
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) { Start-Sleep 2; try { $r = Invoke-RestMethod "http://127.0.0.1:8868/gesund" -TimeoutSec 2; $ok = $r.ok } catch {} }
if ($ok) {
  Write-Host "Fertig! Joum-OCR läuft. Belege werden jetzt in Sekunden auf dem Lenovo gelesen." -ForegroundColor Green
  Write-Host "In JoumHome unter Mehr → Einstellungen → KI-Check steht jetzt: joumOcr: true"
} else {
  Write-Host "Der Dienst antwortet noch nicht. Bitte Lenovo einmal neu starten und dann den KI-Check ansehen." -ForegroundColor Yellow
}
