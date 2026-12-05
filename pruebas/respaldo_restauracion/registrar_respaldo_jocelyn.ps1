param(
    [Parameter(Mandatory = $true)][ValidatePattern('^\d{17}$')][string]$Sesion,
    [ValidatePattern('^([01]\d|2[0-3]):[0-5]\d$')][string]$HoraDiaria = '02:00',
    [switch]$PruebaEnUnMinuto
)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$worker = Join-Path $PSScriptRoot 'respaldo_automatico_jocelyn.mjs'
$taskName = 'SINAC_Jocelyn_Respaldo_Laboratorio'
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing) { throw 'La tarea ya existe. No se sobrescribirá; revise su configuración antes de modificarla.' }
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".sinac-lab\$Sesion\drive_recovery.dpapi"))) {
    throw 'No se encontró la clave de laboratorio protegida con DPAPI.'
}
$zone = [TimeZoneInfo]::FindSystemTimeZoneById('Central Standard Time (Mexico)')
$nowMexico = [TimeZoneInfo]::ConvertTimeFromUtc([DateTime]::UtcNow, $zone)
$dailyDate = $nowMexico.Date.Add([TimeSpan]::ParseExact($HoraDiaria, 'hh\:mm', $null))
if ($dailyDate -le $nowMexico) { $dailyDate = $dailyDate.AddDays(1) }
$dailyBoundary = $dailyDate.ToString('yyyy-MM-ddTHH:mm:ss') + '-06:00'
$onceTrigger = ''
$testBoundary = $null
if ($PruebaEnUnMinuto) {
    $testBoundary = $nowMexico.AddMinutes(1).ToString('yyyy-MM-ddTHH:mm:ss') + '-06:00'
    $onceTrigger = "<TimeTrigger><StartBoundary>$testBoundary</StartBoundary><Enabled>true</Enabled></TimeTrigger>"
}
$userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$escape = { param($value) [Security.SecurityElement]::Escape([string]$value) }
$exeXml = & $escape $nodeExe
$argsXml = & $escape ('"{0}" --execute --session {1} --auto' -f $worker, $Sesion)
$rootXml = & $escape $projectRoot
$xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.3" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
 <RegistrationInfo><Description>Respaldo diario de laboratorio SINAC Jocelyn. Clave DPAPI, datos ficticios, sin acceso a producción ni subida automática a Drive.</Description></RegistrationInfo>
 <Triggers><CalendarTrigger><StartBoundary>$dailyBoundary</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>$onceTrigger</Triggers>
 <Principals><Principal id="Author"><UserId>$userSid</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
 <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><Enabled>true</Enabled><WakeToRun>false</WakeToRun><ExecutionTimeLimit>PT10M</ExecutionTimeLimit></Settings>
 <Actions Context="Author"><Exec><Command>$exeXml</Command><Arguments>$argsXml</Arguments><WorkingDirectory>$rootXml</WorkingDirectory></Exec></Actions>
</Task>
"@
$task = Register-ScheduledTask -TaskName $taskName -Xml $xml -ErrorAction Stop
$evidenceDir = Join-Path $projectRoot 'pruebas\evidencias_jocelyn\automatizacion'
New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null
Export-ScheduledTask -TaskName $taskName | Set-Content -LiteralPath (Join-Path $evidenceDir 'tarea_registrada.xml') -Encoding Unicode
$record = [ordered]@{
 tarea = $taskName; estado = [string]$task.State; sesion = $Sesion; horaDiaria = $HoraDiaria
 zonaHoraria = 'America/Mexico_City'; inicioDiario = $dailyBoundary; disparadorPrueba = $testBoundary
 requiereSesionWindowsAbierta = $true; requiereEquipoDisponible = $true; despiertaEquipo = $false
 almacenamientoExternoAutomatico = $false; alcance = 'LABORATORIO_LOCAL_SINTETICO'
}
$record | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $evidenceDir 'registro_tarea.json') -Encoding UTF8
$record | ConvertTo-Json
