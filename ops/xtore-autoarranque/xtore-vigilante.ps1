[CmdletBinding(SupportsShouldProcess)]
param([switch]$AlIniciarSesion)

$ErrorActionPreference = 'Stop'
$directory = Join-Path $env:LOCALAPPDATA 'AdmiraNeXT\Xtore'
$lastOpen = Join-Path $directory 'ultima-apertura.txt'
$unknownSince = Join-Path $directory 'desconocido-desde.txt'
$madrid = [TimeZoneInfo]::FindSystemTimeZoneById('Romance Standard Time')

function Write-Log($Message) {
    $line = '{0:o} {1}' -f [DateTimeOffset]::UtcNow, $Message
    if ($WhatIfPreference) { Write-Output $line; return }
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    Add-Content -LiteralPath (Join-Path $directory 'vigilante.log') -Value $line -Encoding utf8
}

function Read-Time($Path) {
    $value = 0L
    if (Test-Path -LiteralPath $Path) {
        [void][long]::TryParse((Get-Content -LiteralPath $Path -Raw).Trim(), [ref]$value)
    }
    return $value
}

function Open-Analyzer($Reason) {
    if (!$PSCmdlet.ShouldProcess('Chrome', "Abrir Xtore ($Reason)")) { return }
    $chrome = Get-Command chrome.exe -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty Source
    if (!$chrome) {
        $chrome = @($env:LOCALAPPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)}) |
            Where-Object { $_ } |
            ForEach-Object { Join-Path $_ 'Google\Chrome\Application\chrome.exe' } |
            Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    }
    if (!$chrome) { throw 'Chrome no encontrado' }
    Start-Process -FilePath $chrome -ArgumentList '--new-window', 'https://admira.tv/videoanalytics/xtore/?auto=1'
    Write-Log "Ventana abierta ($Reason)"
    Set-Content -LiteralPath $lastOpen -Value ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
}

function Invoke-Watchdog {
    $now = [DateTimeOffset]::UtcNow
    $hour = [TimeZoneInfo]::ConvertTime($now, $madrid).Hour
    if ($hour -lt 9 -or $hour -ge 21) { return }
    $seconds = $now.ToUnixTimeSeconds()
    $data = Invoke-RestMethod -Uri 'https://admira.tv/videoanalytics/api/pasos-hoy' -TimeoutSec 10
    if (!$data.ok) { throw 'pasos-hoy no disponible' }
    $unknown = $data.analisis.estado -eq 'desconocido' -and
        $data.persona -eq 0 -and $data.coche -eq 0 -and $data.moto -eq 0 -and $data.bici -eq 0
    $stopped = $data.aviso -eq 'analisis_parado'
    if ($unknown) {
        $since = Read-Time $unknownSince
        $dayStart = [TimeZoneInfo]::ConvertTimeToUtc(
            [TimeZoneInfo]::ConvertTime($now, $madrid).Date.AddHours(9), $madrid)
        if ($since -lt ([DateTimeOffset]$dayStart).ToUnixTimeSeconds()) {
            $since = $seconds
            if (!$WhatIfPreference) {
                New-Item -ItemType Directory -Path $directory -Force | Out-Null
                Set-Content -LiteralPath $unknownSince -Value $seconds
            }
        }
        $stopped = $seconds - $since -ge 600
    } elseif (!$WhatIfPreference -and (Test-Path -LiteralPath $unknownSince)) {
        Remove-Item -LiteralPath $unknownSince
    }
    if ($stopped -and $seconds - (Read-Time $lastOpen) -ge 900) {
        Open-Analyzer $data.analisis.estado
    }
}

if ($AlIniciarSesion) {
    try { Open-Analyzer 'inicio de sesion' } catch { Write-Log 'No se pudo abrir Chrome al iniciar sesion' }
}
do {
    try { Invoke-Watchdog } catch { Write-Log 'Error al consultar pasos-hoy o abrir Chrome' }
    if ($AlIniciarSesion -and !$WhatIfPreference) { Start-Sleep -Seconds 300 }
} while ($AlIniciarSesion -and !$WhatIfPreference)
