<#
  Corsair Galleon 100 SD como player de admira.tv en un PC Windows AdmiraNeXT de Planeta 7 (AdmiraNeXT01…05).
  Woz, 23-nov-2026 (Carlos t1372u/t1373u: «poder conectarlo a cualquier ordenador de AdmiraNeXT en Planeta 7»).

  Uso (PowerShell del usuario, SIN administrador):
    powershell -NoProfile -ExecutionPolicy Bypass -File .\admiranext-galleon.ps1 instalar
    … arrancar | parar | estado | captura | navegador

  instalar  → Node portable (si no hay Node >= 20) y dependencias en %USERPROFILE%\.admira-galleon, Chrome for Testing
              propio en %USERPROFILE%\.admira-galleon\browsers, copia del adaptador y tarea programada de usuario
              «AdmiraGalleonPlayer» (al iniciar sesión, oculta). Luego arranca.
  navegador → (re)instala sólo el Chrome for Testing del adaptador.
  arrancar  → refresca la copia del adaptador desde esta carpeta y (re)lanza el servicio.
  parar     → parada limpia (stop.flag): suelta el teclado, cierra su Chrome y no se relanza.
  estado    → tarea, status.json y últimas líneas del registro.
  captura   → copia a %USERPROFILE%\Pictures\AdmiraCapturas lo último volcado por USB (LCD y teclas).

  Normas de Carlos: nada aparece en los monitores (Chrome headless propio, procesos sin ventana), no se roba el foco y
  nunca se abre el Chrome del usuario. Si Elgato Stream Deck (StreamDeck.exe) o Corsair iCUE (iCUE.exe) están abiertos,
  el adaptador cede el teclado y espera. El servicio corre siempre: en cuanto se enchufa el Galleon lo toma y al
  desenchufarlo pasa a standby (sin latido; a los 30 s cierra su Chrome). No usa ni guarda ningún secreto.
  Opcional: -Maquina AdmiraNeXT03 fuerza el nombre del equipo en el latido (por defecto sale del nombre del PC).
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)][ValidateSet('instalar', 'navegador', 'arrancar', 'parar', 'estado', 'captura')][string]$Accion = 'estado',
  [string]$Maquina = '',
  [int]$NodeMayor = 24
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest va 10× más rápido sin barra
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Runtime = if ($env:ADMIRA_GALLEON_HOME) { $env:ADMIRA_GALLEON_HOME } else { Join-Path $env:USERPROFILE '.admira-galleon' }
$TaskName = 'AdmiraGalleonPlayer'
$Files = 'galleon-usb.cjs', 'galleon-frames.cjs', 'galleon-platform.cjs', 'galleon-supervisor.cjs', 'package.json'
$RawBase = 'https://raw.githubusercontent.com/csilvasantin/admira-tv/main/tools/galleon-player'
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null

function Ok($m) { Write-Host "OK  $m" -ForegroundColor Green }
function Info($m) { Write-Host ".. $m" }
function Warn($m) { Write-Host "!!  $m" -ForegroundColor Yellow }

function Find-Node {
  $portable = Join-Path $Runtime 'node\node.exe'
  if (Test-Path $portable) { return $portable }
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd) {
    $v = (& $cmd.Source -p 'process.versions.node.split(".")[0]') 2>$null
    if ([int]$v -ge 20) { return $cmd.Source }
  }
  return $null
}

function Install-NodePortable {
  # Node oficial (zip, sin instalador ni admin) de la última LTS de la rama $NodeMayor, con su SHA-256 comprobado.
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  $index = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
  $release = $index | Where-Object { $_.version -like "v$NodeMayor.*" -and $_.lts } | Select-Object -First 1
  if (-not $release) { throw "no encuentro una LTS de Node $NodeMayor en nodejs.org" }
  $name = "node-$($release.version)-win-$arch"
  $zip = Join-Path $env:TEMP "$name.zip"
  Info "Node portable $($release.version) ($arch) en $Runtime\node…"
  Invoke-WebRequest "https://nodejs.org/dist/$($release.version)/$name.zip" -OutFile $zip -UseBasicParsing
  $sums = (Invoke-WebRequest "https://nodejs.org/dist/$($release.version)/SHASUMS256.txt" -UseBasicParsing).Content
  $expected = ($sums -split "`n" | Where-Object { $_ -match "\s$name\.zip$" }) -replace '\s.*$', ''
  $actual = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
  if (-not $expected -or $actual -ne $expected.Trim().ToLower()) { Remove-Item $zip -Force; throw 'el zip de Node no cuadra con SHASUMS256: no lo instalo' }
  $tmp = Join-Path $env:TEMP "admira-node-$PID"
  Expand-Archive $zip -DestinationPath $tmp -Force
  $dest = Join-Path $Runtime 'node'
  if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
  Move-Item (Join-Path $tmp $name) $dest
  Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
  Ok "Node $($release.version) en $dest"
}

function Get-Node {
  $node = Find-Node
  if (-not $node) { Install-NodePortable; $node = Find-Node }
  if (-not $node) { throw 'no hay Node' }
  return $node
}

function Invoke-Npm($node) {
  $cli = Join-Path (Split-Path $node) 'node_modules\npm\bin\npm-cli.js'
  if (-not (Test-Path $cli)) { $cli = Join-Path (Split-Path (Split-Path $node)) 'lib\node_modules\npm\bin\npm-cli.js' }
  $env:Path = (Split-Path $node) + ';' + $env:Path   # los scripts de instalación (node-hid, sharp) necesitan node en el PATH
  Push-Location $Runtime
  try { & $node $cli install --omit=dev --no-audit --no-fund --loglevel=error; if ($LASTEXITCODE) { throw "npm install falló ($LASTEXITCODE)" } }
  finally { Pop-Location }
}

function Get-ChromeBin {
  Get-ChildItem (Join-Path $Runtime 'browsers\chrome') -Directory -Filter 'win*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | ForEach-Object {
      foreach ($sub in 'chrome-win64', 'chrome-win32', 'chrome-win-arm64') { $exe = Join-Path $_.FullName "$sub\chrome.exe"; if (Test-Path $exe) { return $exe } }
    } | Select-Object -First 1
}

function Install-Browser($node) {
  Info "Chrome for Testing (estable) en $Runtime\browsers…"
  $cli = Join-Path $Runtime 'node_modules\@puppeteer\browsers\lib\main-cli.js'
  if (-not (Test-Path $cli)) { throw 'faltan las dependencias: ejecuta instalar' }
  Push-Location $Runtime
  try { & $node $cli install chrome@stable --path (Join-Path $Runtime 'browsers') | Out-Null; if ($LASTEXITCODE) { throw "no se ha podido instalar Chrome for Testing ($LASTEXITCODE)" } }
  finally { Pop-Location }
  $bin = Get-ChromeBin
  if (-not $bin) { throw 'no se ha podido instalar Chrome for Testing' }
  Ok $bin
}

function Copy-Adapter {
  # Desde esta carpeta (repo clonado) o, si el .ps1 se bajó suelto, desde main en GitHub (repo público, sin claves).
  foreach ($f in $Files) {
    $src = Join-Path $Here $f
    $dst = Join-Path $Runtime $f
    if (Test-Path $src) { if ([IO.Path]::GetFullPath($src) -ne [IO.Path]::GetFullPath($dst)) { Copy-Item $src $dst -Force } }
    else { Info "bajo $f de GitHub (main)…"; Invoke-WebRequest "$RawBase/$f" -OutFile (Join-Path $Runtime $f) -UseBasicParsing }
  }
  if ($Maquina) { Set-Content -Path (Join-Path $Runtime 'machine.txt') -Value $Maquina -Encoding ASCII }
  # Una copia del propio instalador junto al adaptador: luego basta con  & "$env:USERPROFILE\.admira-galleon\admiranext-galleon.ps1" estado
  $self = $PSCommandPath
  $selfDst = Join-Path $Runtime 'admiranext-galleon.ps1'
  if ($self -and (Test-Path $self) -and ([IO.Path]::GetFullPath($self) -ne [IO.Path]::GetFullPath($selfDst))) { Copy-Item $self $selfDst -Force }
}

function Write-Launcher($node) {
  # Lanzador oculto: wscript corre el vigilante con la ventana escondida (0) y sin esperar. Con conhost --headless de
  # reserva si VBScript no está (Windows 11 lo retirará). El nombre de máquina forzado (-Maquina) vive en machine.txt.
  $vbs = Join-Path $Runtime 'galleon-oculto.vbs'
  $content = "Set sh = CreateObject(""WScript.Shell"")`r`nSet env = sh.Environment(""Process"")`r`nenv(""ADMIRA_GALLEON_HOME"") = ""$Runtime""`r`n" +
    "sh.CurrentDirectory = ""$Runtime""`r`nsh.Run """"""$node"""" """"$Runtime\galleon-supervisor.cjs"""""", 0, False`r`n"
  Set-Content -Path $vbs -Value $content -Encoding ASCII
  return $vbs
}

function Get-LaunchAction($vbs) {
  $wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
  if (Test-Path $wscript) { return New-ScheduledTaskAction -Execute $wscript -Argument "//B //Nologo `"$vbs`"" -WorkingDirectory $Runtime }
  $node = Get-Node
  return New-ScheduledTaskAction -Execute (Join-Path $env:WINDIR 'System32\conhost.exe') -Argument "--headless `"$node`" `"$Runtime\galleon-supervisor.cjs`"" -WorkingDirectory $Runtime
}

function Register-Task($node) {
  $vbs = Write-Launcher $node
  $user = "$env:USERDOMAIN\$env:USERNAME"
  try {
    $action = Get-LaunchAction $vbs
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $settings = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'admira.tv · Corsair Galleon 100 SD (tools/galleon-player)' -Force | Out-Null
    Remove-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'AdmiraGalleonPlayer.lnk') -ErrorAction SilentlyContinue
    Ok "tarea programada $TaskName (al iniciar sesión de $user, oculta)"
  } catch {
    # Sin permiso para tareas (directiva del equipo): acceso directo en Inicio del usuario, también oculto vía wscript.
    Warn "no pude registrar la tarea ($($_.Exception.Message)); uso la carpeta Inicio del usuario"
    $lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'AdmiraGalleonPlayer.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $s = $shell.CreateShortcut($lnk); $s.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'; $s.Arguments = "//B //Nologo `"$vbs`""; $s.WorkingDirectory = $Runtime; $s.WindowStyle = 7; $s.Save()
    Ok "inicio automático: $lnk"
  }
}

function Get-AdapterPids {
  # Procesos node del adaptador y su vigilante de ESTE usuario (por la ruta del script en la línea de órdenes).
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and ($_.CommandLine -like "*$Runtime\galleon-usb.cjs*" -or $_.CommandLine -like "*$Runtime\galleon-supervisor.cjs*") } |
    Select-Object -ExpandProperty ProcessId
}

function Stop-Adapter {
  if (-not (Get-AdapterPids)) { return }
  Set-Content -Path (Join-Path $Runtime 'stop.flag') -Value (Get-Date -Format o) -Encoding ASCII
  for ($i = 0; $i -lt 40 -and (Get-AdapterPids); $i++) { Start-Sleep -Milliseconds 500 }
  $left = Get-AdapterPids
  if ($left) { Warn 'no paró solo en 20 s: lo cierro'; $left | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }
  Remove-Item (Join-Path $Runtime 'stop.flag') -ErrorAction SilentlyContinue
}

function Start-Adapter($node) {
  Copy-Adapter
  Stop-Adapter
  $vbs = Write-Launcher $node
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Start-ScheduledTask -TaskName $TaskName }
  else { Start-Process -FilePath (Join-Path $env:WINDIR 'System32\wscript.exe') -ArgumentList '//B', '//Nologo', "`"$vbs`"" -WindowStyle Hidden }
  Ok "adaptador en marcha · registro: $Runtime\player.log"
}

switch ($Accion) {
  'instalar' {
    $node = Get-Node
    Copy-Adapter
    Info "dependencias (npm) en $Runtime…"
    Invoke-Npm $node
    Install-Browser $node
    Register-Task $node
    Start-Adapter $node
  }
  'navegador' { Install-Browser (Get-Node) }
  'arrancar' { $node = Get-Node; if (-not (Get-ChromeBin)) { Warn 'sin Chrome for Testing: ejecuta navegador' }; Start-Adapter $node }
  'parar' { Stop-Adapter; Ok 'parado; el teclado queda libre' }
  'estado' {
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($task) { Write-Host "tarea $TaskName : $($task.State)" } else { Write-Host '· sin tarea programada' }
    $pids = Get-AdapterPids; Write-Host ('procesos: ' + $(if ($pids) { $pids -join ', ' } else { 'ninguno' }))
    $status = Join-Path $Runtime 'status.json'
    if (Test-Path $status) { Get-Content $status -Raw | ConvertFrom-Json | ConvertTo-Json -Depth 6 } else { Write-Host '· sin status.json' }
    $log = Join-Path $Runtime 'player.log'
    if (Test-Path $log) { Get-Content $log -Tail 15 }
  }
  'captura' {
    $lcd = Join-Path $Runtime 'last-lcd.png'
    if (-not (Test-Path $lcd)) { Write-Host 'todavía no ha salido ningún fotograma por USB'; exit 1 }
    $out = Join-Path ([Environment]::GetFolderPath('MyPictures')) 'AdmiraCapturas'
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    $ts = Get-Date -Format 'yyyyMMdd-HHmmss'
    Copy-Item $lcd (Join-Path $out "galleon-$ts-lcd.png")
    $keys = Join-Path $Runtime 'last-keys.png'
    if (Test-Path $keys) { Copy-Item $keys (Join-Path $out "galleon-$ts-teclas.png") }
    Get-ChildItem $out -Filter "galleon-$ts-*" | ForEach-Object { $_.FullName }
  }
}
