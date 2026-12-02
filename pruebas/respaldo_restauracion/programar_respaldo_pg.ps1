# Script de respaldo PostgreSQL — responsable original: Royner Gutiérrez Ugalde
# Este script puede registrar una tarea con schtasks, pero no demuestra por sí solo su ejecución automática.

param(
    [switch]$RegistrarTarea,
    [switch]$EjecutarAhora
)

$PSScriptRootAbsolute = (Resolve-Path $PSScriptRoot).Path
$ProyectoRoot = (Resolve-Path (Join-Path $PSScriptRootAbsolute '..\..')).Path
$ScriptRespaldo = Join-Path $PSScriptRootAbsolute 'respaldo_postgresql.js'
$NodeCommand = (Get-Command node -ErrorAction SilentlyContinue)

if (-not $NodeCommand) {
    Write-Error 'Node.js no está disponible en PATH. Instale Node.js o configure una ruta absoluta segura antes de registrar la tarea.'
    exit 1
}

$NodePath = $NodeCommand.Source
$NombreTarea = 'SINAC_Respaldo_Automatico_PostgreSQL'

Write-Host '=== RESPALDO POSTGRESQL (CONFIGURACIÓN LOCAL) ===' -ForegroundColor Cyan
Write-Host "Proyecto: $ProyectoRoot"
Write-Host "Script objetivo: $ScriptRespaldo"
Write-Host 'Nota: la carpeta local no constituye una copia externa independiente.'
Write-Host 'Nota: esta tarea no se ejecutará si el equipo está apagado.'

if ($RegistrarTarea) {
    if (-not $env:BACKUP_PASSPHRASE -or -not $env:BACKUP_DIR) {
        Write-Error 'Registro cancelado: configure BACKUP_PASSPHRASE y BACKUP_DIR en el entorno seguro de la cuenta que ejecutará la tarea.'
        exit 1
    }

    $Comando = ('"{0}" "{1}" --auto' -f $NodePath, $ScriptRespaldo)
    & schtasks.exe /Create /TN $NombreTarea /TR $Comando /SC DAILY /ST 02:00 /F

    if ($LASTEXITCODE -ne 0) {
        Write-Error 'No fue posible registrar la tarea con schtasks.'
        exit $LASTEXITCODE
    }

    Write-Host 'Tarea registrada. Verifique el estado y una ejecución real antes de declarar automatización comprobada.' -ForegroundColor Yellow
}

if ($EjecutarAhora) {
    Write-Host 'Ejecutando manualmente el respaldo...' -ForegroundColor Yellow
    & $NodePath $ScriptRespaldo
    exit $LASTEXITCODE
}

if (-not $RegistrarTarea -and -not $EjecutarAhora) {
    Write-Host 'Use -RegistrarTarea para intentar registrar la tarea o -EjecutarAhora para una ejecución manual.'
}
