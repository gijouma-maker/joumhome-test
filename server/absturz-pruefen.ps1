# Joum: Warum ist der Lenovo abgestürzt? Liest die Windows-Ereignisse der letzten 3 Tage (nur lesen, ändert nichts).
# Ausführen: PowerShell als Administrator →  irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/absturz-pruefen.ps1 | iex
$ab = (Get-Date).AddDays(-3)
$ids = 41, 6008, 1001, 18, 19, 20, 47, 4101, 125, 86, 137, 1074
$e = Get-WinEvent -FilterHashtable @{ LogName = "System"; StartTime = $ab } -ErrorAction SilentlyContinue | Where-Object { @(41, 1001, 6008) -contains $_.Id -or $_.ProviderName -match "WHEA|Thermal|amdkmdag|Display|Tailscale|wintun" } | Select-Object -First 40
$a = Get-WinEvent -FilterHashtable @{ LogName = "Application"; StartTime = $ab; Level = 1, 2 } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match "ollama|node|amd|vulkan" } | Select-Object -First 10
$t = @()
$t += "=== Joum Absturz-Check $(Get-Date -Format 'dd.MM.yyyy HH:mm') ==="
$t += "Laufzeit seit Start: " + ((Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime).ToString("hh\:mm")
try { $tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object -First 1; $t += "Temperatur jetzt: " + [math]::Round($tz.CurrentTemperature / 10 - 273.15) + " °C" } catch {}
$t += "Grafikchip-Schalter OLLAMA_IGPU_ENABLE: Maschine=" + [Environment]::GetEnvironmentVariable("OLLAMA_IGPU_ENABLE", "Machine") + " Benutzer=" + [Environment]::GetEnvironmentVariable("OLLAMA_IGPU_ENABLE", "User") + " (leer = aus)"
$dumps = Get-ChildItem C:\Windows\Minidump -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 5
if ($dumps) { $t += "Absturzberichte: " + (($dumps | ForEach-Object { $_.LastWriteTime.ToString("dd.MM HH:mm") }) -join ", ") }
$wu = Get-WinEvent -FilterHashtable @{ LogName = "System"; ProviderName = "Microsoft-Windows-WindowsUpdateClient"; StartTime = (Get-Date).AddHours(-6) } -ErrorAction SilentlyContinue | Select-Object -First 6
foreach ($x in $wu) { $t += "Update: $($x.TimeCreated.ToString('dd.MM HH:mm')) | " + (($x.Message -split "`n")[0]).Trim().Substring(0, [Math]::Min(140, (($x.Message -split "`n")[0]).Trim().Length)) }
$t += "Freier Arbeitsspeicher: " + [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB, 1) + " GB"
$t += "--- System ---"
foreach ($x in $e) { $t += "$($x.TimeCreated.ToString('dd.MM HH:mm')) | $($x.Id) | $($x.ProviderName) | " + (($x.Message -split "`n")[0]).Trim().Substring(0, [Math]::Min(160, (($x.Message -split "`n")[0]).Trim().Length)) }
$t += "--- Programme ---"
foreach ($x in $a) { $t += "$($x.TimeCreated.ToString('dd.MM HH:mm')) | $($x.ProviderName) | " + (($x.Message -split "`n")[0]).Trim().Substring(0, [Math]::Min(160, (($x.Message -split "`n")[0]).Trim().Length)) }
# Welcher Treiber hat den Bluescreen ausgelöst? (kostenloses Werkzeug BlueScreenView von NirSoft liest die Minidumps)
$t += "--- Bluescreen-Auswertung ---"
$md = Get-ChildItem "$env:SystemRoot\Minidump\*.dmp" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
$t += "Minidumps: " + @($md).Count + ($(if ($md) { " (neuester " + $md[0].LastWriteTime.ToString("dd.MM HH:mm") + ")" } else { " – keine gefunden" }))
$t += "Dump-Einstellung: " + (Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Control\CrashControl" -ErrorAction SilentlyContinue).CrashDumpEnabled + " (3 = Minidump, 7 = automatisch)"
if ($md) {
  $bsv = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\NirSoft.BlueScreenView*\BlueScreenView.exe", "$env:ProgramFiles\NirSoft\BlueScreenView\BlueScreenView.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $bsv) { Write-Host "Lade BlueScreenView (NirSoft, kostenlos) ..."; winget install --id NirSoft.BlueScreenView -e --accept-source-agreements --accept-package-agreements --silent | Out-Null
    $bsv = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\NirSoft.BlueScreenView*\BlueScreenView.exe", "$env:ProgramFiles\NirSoft\BlueScreenView\BlueScreenView.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 }
  if ($bsv) { $out = Join-Path $env:TEMP "joum-bsv.txt"; Start-Process $bsv.FullName -ArgumentList "/stext `"$out`"" -Wait
    if (Test-Path $out) { $t += (Get-Content $out | Where-Object { $_ -match "Dump File|Crash Time|Bug Check String|Caused By Driver|Caused By Address|Crash Address" } | Select-Object -First 30) } }
  else { $t += "BlueScreenView nicht verfügbar." }
}
$txt = $t -join "`r`n"
$txt | Set-Clipboard
Write-Host $txt
Write-Host ""
Write-Host "Steht jetzt in der Zwischenablage – einfach im Claude-Chat einfügen." -ForegroundColor Green
