[CmdletBinding(SupportsShouldProcess)]
param([switch]$Desinstalar)

$ErrorActionPreference = 'Stop'
$name = 'AdmiraNeXT-XtoreAnalisis'
if ($Desinstalar) {
    if ($PSCmdlet.ShouldProcess($name, 'Quitar tarea programada') -and
        (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue)) {
        Stop-ScheduledTask -TaskName $name
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
    }
    return
}

$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$script = Join-Path $PSScriptRoot 'xtore-vigilante.ps1'
$arguments = '-NoProfile -WindowStyle Hidden -File "{0}" -AlIniciarSesion' -f $script
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
if ($PSCmdlet.ShouldProcess($name, 'Registrar tarea programada para el usuario actual')) {
    Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force
}
