# Eigene Adresse für jede App (kostenlos, Tailscale Funnel)
# Jede App bekommt einen eigenen "Tailscale-Rechner" mit eigenem Namen:
#   https://joumhome.<tailnet>.ts.net  ·  https://wn.<tailnet>.ts.net  ·  https://joumlive.<tailnet>.ts.net
# Die alten Adressen (joum.…:443/:8443/:10000) laufen weiter, bis alle neuen funktionieren.
# Voraussetzung: install-windows.ps1 ist schon gelaufen (Apps laufen auf 8081/8080/8082).
# Start: PowerShell als Administrator →
#   irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/eigene-namen-windows.ps1 | iex

$ErrorActionPreference = "Stop"
$Basis = "C:\Joum"
$TS = "C:\Program Files\Tailscale"
$Namen = @(
  @{ Host = "joumhome"; Port = 8081; Pfad = "/";      App = "JoumHome" },
  @{ Host = "wn";   Port = 8080; Pfad = "/team/"; App = "WN Entruempelung" },
  @{ Host = "joumlive"; Port = 8082; Pfad = "/";      App = "JoumLive" }
)
if (-not (Test-Path "$TS\tailscaled.exe")) { throw "Tailscale nicht gefunden. Bitte zuerst install-windows.ps1 ausführen." }

$ok = @{}

foreach ($n in $Namen) {
  $h = $n.Host
  $dir = Join-Path $Basis "ts\$h"; New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $pipe = "\\.\pipe\ProtectedPrefix\Administrators\joum-ts-$h"  # Windows verlangt diesen geschützten Bereich
  Write-Host ""; Write-Host "== $($n.App) bekommt den Namen '$h' ==" -ForegroundColor Cyan

  # eigener Tailscale-Dienst nur für diese App (ohne zweite Netzwerkkarte)
  $start = Join-Path $Basis "ts-$h-start.ps1"
  @(
    "Get-CimInstance Win32_Process -Filter `"Name='powershell.exe'`" | Where-Object { `$_.CommandLine -like '*ts-$h-start.ps1*' -and `$_.ProcessId -ne `$PID } | ForEach-Object { Stop-Process -Id `$_.ProcessId -Force -ErrorAction SilentlyContinue }",
    "Get-CimInstance Win32_Process -Filter `"Name='tailscaled.exe'`" | Where-Object { `$_.CommandLine -like '*joum-ts-$h*' } | ForEach-Object { Stop-Process -Id `$_.ProcessId -Force -ErrorAction SilentlyContinue }",
    "while (`$true) {",
    "  & '$TS\tailscaled.exe' --tun=userspace-networking --statedir='$dir' --socket='$pipe' --port=0 *>> '$Basis\ts-$h.log'",
    "  Start-Sleep 5",
    "}"
  ) | Set-Content -Encoding UTF8 $start
  $vbs = Join-Path $Basis "ts-$h-start.vbs"
  "CreateObject(""WScript.Shell"").Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -File """"$start"""""", 0, False" | Set-Content -Encoding ASCII $vbs
  $aktion = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`""
  $ausloeser = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $einst = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
  $wer = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Highest
  Register-ScheduledTask -TaskName "Joum-ts-$h" -Action $aktion -Trigger $ausloeser -Settings $einst -Principal $wer -Force | Out-Null
  Stop-ScheduledTask -TaskName "Joum-ts-$h" -ErrorAction SilentlyContinue
  Remove-Item "$Basis\ts-$h.log" -Force -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName "Joum-ts-$h"
  # warten, bis der eigene Tailscale-Dienst bereit ist (bis 40 s)
  $bereit = $false
  for ($i = 0; $i -lt 40 -and -not $bereit; $i++) {
    Start-Sleep 1
    $alt = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $aus = (& "$TS\tailscale.exe" --socket="$pipe" status 2>&1 | Out-String)
    $ErrorActionPreference = $alt
    $bereit = ($aus -notmatch "failed to connect|cannot find")
  }
  if (-not $bereit) {
    Write-Host "Der Tailscale-Dienst fuer '$h' startet nicht. Bitte ein Foto von diesem Fenster an Claude schicken:" -ForegroundColor Yellow
    $info = Get-ScheduledTaskInfo -TaskName "Joum-ts-$h" -ErrorAction SilentlyContinue
    if ($info) { Write-Host ("Aufgabe: letzter Start {0}, Ergebnis {1}" -f $info.LastRunTime, $info.LastTaskResult) }
    if (Test-Path "$Basis\ts-$h.log") { Get-Content "$Basis\ts-$h.log" -Tail 15 | Out-Host } else { Write-Host "(kein Protokoll $Basis\ts-$h.log)" }
    Write-Host "Die alten Adressen laufen unveraendert weiter." -ForegroundColor Yellow
    return
  }

  # anmelden (beim ersten Mal öffnet sich der Browser: mit joum.apps@gmail.com bestätigen)
  $st = ""; try { $st = (& "$TS\tailscale.exe" --socket="$pipe" status --json | ConvertFrom-Json).BackendState } catch {}
  if ($st -ne "Running") {
    Write-Host "Gleich öffnet sich der Browser: '$h' mit joum.apps@gmail.com verbinden (Connect)."
    $j = Start-Job -ScriptBlock { param($ts, $p, $hn) & "$ts\tailscale.exe" --socket="$p" up --hostname=$hn --unattended 2>&1 } -ArgumentList $TS, $pipe, $h
    $url = $null
    for ($i = 0; $i -lt 60 -and -not $url; $i++) {
      Start-Sleep 1
      $txt = (Receive-Job $j -Keep | Out-String)
      if ($txt -match "(https://login\.tailscale\.com/\S+)") { $url = $Matches[1] }
    }
    if ($url) { Start-Process $url; Write-Host "Link: $url" }
    Wait-Job $j -Timeout 300 | Out-Null
    Receive-Job $j | Out-Host
  }
  & "$TS\tailscale.exe" --socket="$pipe" funnel --bg $n.Port | Out-Host
  $st = ""; try { $st = (& "$TS\tailscale.exe" --socket="$pipe" status --json | ConvertFrom-Json).BackendState } catch {}
  $ok[$h] = ($st -eq "Running")
  if (-not $ok[$h]) { Write-Host "'$h' ist noch nicht verbunden – Foto von diesem Fenster an Claude schicken." -ForegroundColor Yellow }
}

Start-Sleep 3
$tailnet = ""
try { $tailnet = ((& "$TS\tailscale.exe" status --json | ConvertFrom-Json).MagicDNSSuffix).TrimEnd(".") } catch {}
Write-Host ""
Write-Host "==============================================================" -ForegroundColor Green
Write-Host " Fertig! Jede App hat jetzt ihre eigene Adresse:" -ForegroundColor Green
foreach ($n in $Namen) { Write-Host (" {0,-17} https://{1}.{2}{3}" -f $n.App, $n.Host, $tailnet, $n.Pfad) }
if (($ok.Values | Where-Object { -not $_ }).Count -eq 0) {
  Write-Host " Die alten Adressen (joum.${tailnet}:8443 usw.) bleiben vorerst zusätzlich an."
} else {
  Write-Host " Nicht alles verbunden – die alten Adressen laufen unverändert weiter." -ForegroundColor Yellow
}
Write-Host " Später Joum 4D dazu: einfach eine weitere Zeile in dieses Skript (Name '4d')."
Write-Host "==============================================================" -ForegroundColor Green
