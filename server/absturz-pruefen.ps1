# Joum: Warum ist der Lenovo abgestürzt? Liest die Windows-Ereignisse der letzten 3 Tage (nur lesen, ändert nichts).
# Ausführen: PowerShell als Administrator →  irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/absturz-pruefen.ps1 | iex
$ab = (Get-Date).AddDays(-3)
$ids = 41, 6008, 1001, 18, 19, 20, 47, 4101, 125, 86, 137, 1074
$e = Get-WinEvent -FilterHashtable @{ LogName = "System"; StartTime = $ab } -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.Id -or $_.ProviderName -match "WHEA|Thermal|amdkmdag|Display" } | Select-Object -First 25
$a = Get-WinEvent -FilterHashtable @{ LogName = "Application"; StartTime = $ab; Level = 1, 2 } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match "ollama|node|amd|vulkan" } | Select-Object -First 10
$t = @()
$t += "=== Joum Absturz-Check $(Get-Date -Format 'dd.MM.yyyy HH:mm') ==="
$t += "Laufzeit seit Start: " + ((Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime).ToString("hh\:mm")
try { $tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object -First 1; $t += "Temperatur jetzt: " + [math]::Round($tz.CurrentTemperature / 10 - 273.15) + " °C" } catch {}
$t += "Freier Arbeitsspeicher: " + [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB, 1) + " GB"
$t += "--- System ---"
foreach ($x in $e) { $t += "$($x.TimeCreated.ToString('dd.MM HH:mm')) | $($x.Id) | $($x.ProviderName) | " + (($x.Message -split "`n")[0]).Trim().Substring(0, [Math]::Min(160, (($x.Message -split "`n")[0]).Trim().Length)) }
$t += "--- Programme ---"
foreach ($x in $a) { $t += "$($x.TimeCreated.ToString('dd.MM HH:mm')) | $($x.ProviderName) | " + (($x.Message -split "`n")[0]).Trim().Substring(0, [Math]::Min(160, (($x.Message -split "`n")[0]).Trim().Length)) }
$txt = $t -join "`r`n"
$txt | Set-Clipboard
Write-Host $txt
Write-Host ""
Write-Host "Steht jetzt in der Zwischenablage – einfach im Claude-Chat einfügen." -ForegroundColor Green
