# Tarea «AdmiraStreamDeckPrevios» (tiempo real, Carlos 24-nov-2026): proceso residente sin ventana, en la sesión del
# usuario, que pregunta al Stock y a la playlist cada 5 s (peticiones condicionales: 0 bytes si nada cambia).
# Con el plugin com.admira.previos instalado, una pieza nueva con #streamdeck cambia la tecla al momento sin cerrar
# la app de Elgato; solo un cambio de nº de páginas o de destinos reescribe el perfil y reinicia la app.
#   powershell -ExecutionPolicy Bypass -File instalar-sincro-previos.ps1            instala plugin + tarea (o los actualiza)
#   powershell -ExecutionPolicy Bypass -File instalar-sincro-previos.ps1 -Quitar    borra la tarea (el plugin se queda)
#   powershell -ExecutionPolicy Bypass -File instalar-sincro-previos.ps1 -Minutos 3 vuelve al modo antiguo (cada N min)
param([switch]$Quitar, [int]$Minutos = 0)
$nombre = 'AdmiraStreamDeckPrevios'
if ($Quitar) { Unregister-ScheduledTask -TaskName $nombre -Confirm:$false -ErrorAction SilentlyContinue; "quitada $nombre"; return }
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$py = (Get-ScheduledTask -TaskName AdmiraStreamDeckBridge -ErrorAction SilentlyContinue).Actions.Execute
if (-not $py) { $py = (Get-Command pythonw.exe -ErrorAction Stop).Source }

# Plugin: se copia (la app lo carga en su próximo arranque, que hace la propia sincronización al cambiar la estructura)
$origen = Join-Path $aqui 'plugin\com.admira.previos.sdPlugin'
$destino = Join-Path $env:APPDATA 'Elgato\StreamDeck\Plugins\com.admira.previos.sdPlugin'
New-Item -ItemType Directory -Force $destino | Out-Null
Copy-Item -Recurse -Force (Join-Path $origen '*') $destino
[IO.File]::WriteAllText((Join-Path $destino 'bridge.json'), (@{ dir = $aqui; pythonw = $py } | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))   # sin BOM

Stop-ScheduledTask -TaskName $nombre -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -match 'previos\.py.*--vigilar' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$quien = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
if ($Minutos -gt 0) {
  $accion = New-ScheduledTaskAction -Execute $py -Argument ('"{0}" --sincronizar' -f (Join-Path $aqui 'previos.py')) -WorkingDirectory $aqui
  $disparo = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutos)
  $ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disparo -Principal $quien -Settings $ajustes -Force | Out-Null
  "instalada $nombre cada $Minutos min"; return
}
$accion = New-ScheduledTaskAction -Execute $py -Argument ('"{0}" --vigilar' -f (Join-Path $aqui 'previos.py')) -WorkingDirectory $aqui
$disparo = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disparo -Principal $quien -Settings $ajustes -Force | Out-Null
Start-ScheduledTask -TaskName $nombre
"instalada $nombre en tiempo real (residente, cada 5 s) + plugin en $destino"
