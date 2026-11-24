# Tarea «AdmiraStreamDeckPrevios»: cada 3 minutos, en la sesión del usuario y sin ventana, regenera la carpeta
# de previos del Stream Deck XL solo si ha cambiado algo en el Stock (p. ej. una pieza nueva con #streamdeck).
#   powershell -ExecutionPolicy Bypass -File instalar-sincro-previos.ps1            instala o actualiza la tarea
#   powershell -ExecutionPolicy Bypass -File instalar-sincro-previos.ps1 -Quitar    la borra
param([switch]$Quitar, [int]$Minutos = 3)
$nombre = 'AdmiraStreamDeckPrevios'
if ($Quitar) { Unregister-ScheduledTask -TaskName $nombre -Confirm:$false -ErrorAction SilentlyContinue; "quitada $nombre"; return }
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$py = (Get-ScheduledTask -TaskName AdmiraStreamDeckBridge -ErrorAction SilentlyContinue).Actions.Execute
if (-not $py) { $py = (Get-Command pythonw.exe -ErrorAction Stop).Source }
$accion = New-ScheduledTaskAction -Execute $py -Argument ('"{0}" --sincronizar' -f (Join-Path $aqui 'previos.py')) -WorkingDirectory $aqui
$disparo = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutos)
$quien = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
$ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disparo -Principal $quien -Settings $ajustes -Force | Out-Null
"instalada $nombre cada $Minutos min"
