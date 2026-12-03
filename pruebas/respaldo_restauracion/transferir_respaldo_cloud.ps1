<#
.SYNOPSIS
    Descarga un respaldo cifrado de Laravel Cloud y verifica su SHA-256.

.DESCRIPTION
    No expone archivos por HTTP ni modifica Laravel Cloud. SCP solo se usa si el
    operador ya obtuvo un endpoint SSH autorizado por Laravel Cloud. Google Drive
    solo se usa mediante un remote rclone previamente autenticado; este script no
    configura credenciales ni solicita secretos.

    La operación no se ejecuta sin -Ejecutar y -ConfirmarTransferencia.
#>
[CmdletBinding()]
param(
    [switch]$Ejecutar,
    [switch]$ConfirmarTransferencia,
    [string]$SshHost,
    [string]$SshUser,
    [string]$SshKeyPath,
    [string]$RemotePath = '/tmp/sinac-respaldo/sinac-produccion-antes-postgresql.sqlite.enc',
    [string]$Destino = (Join-Path $env:USERPROFILE 'Respaldos_SINAC_Produccion\sinac-produccion-antes-postgresql.sqlite.enc'),
    [string]$Sha256Esperado = '665a4c7d09748df9f3edb2be8c68762c0eb35f58653dbc1d1e68c2c846d048d9',
    [string]$GoogleDriveRemote,
    [string]$GoogleDrivePath,
    [switch]$ConfirmarGoogleDrive
)

$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
    throw $Message
}

function Require-Command([string]$Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Fail "No se encontró '$Name'. Instálelo o use el mecanismo oficial autorizado antes de ejecutar."
    }
}

function Get-Hash([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

if (-not $Ejecutar) {
    Write-Host 'Modo preparación: no se descargó ni copió ningún archivo.' -ForegroundColor Yellow
    Write-Host 'Revise los parámetros y ejecute nuevamente con -Ejecutar -ConfirmarTransferencia.'
    exit 0
}

if (-not $ConfirmarTransferencia) {
    Fail 'Transferencia bloqueada: agregue -ConfirmarTransferencia después de validar el endpoint autorizado.'
}

if ([string]::IsNullOrWhiteSpace($SshHost) -or [string]::IsNullOrWhiteSpace($SshUser)) {
    Fail 'Debe proporcionar -SshHost y -SshUser de un endpoint SSH autorizado; no se adivina un host de Laravel Cloud.'
}

Require-Command 'scp.exe'

if (-not (Test-Path -LiteralPath $SshKeyPath -PathType Leaf)) {
    Fail 'La clave SSH indicada no existe. No se solicitarán contraseñas en este script.'
}

$destinationFull = [System.IO.Path]::GetFullPath($Destino)
$destinationDir = Split-Path -Parent $destinationFull
New-Item -ItemType Directory -Path $destinationDir -Force | Out-Null

if (Test-Path -LiteralPath $destinationFull -PathType Leaf) {
    $existingHash = Get-Hash $destinationFull
    if ($existingHash -ne $Sha256Esperado.ToLowerInvariant()) {
        Fail 'El destino ya existe con un SHA-256 diferente; no se sobrescribirá.'
    }
    Write-Host "El archivo externo ya existe y su SHA-256 coincide: $destinationFull" -ForegroundColor Green
}
else {
    $temporary = Join-Path $destinationDir ('.sinac-transfer-{0}.tmp' -f ([guid]::NewGuid().ToString('N')))
    try {
        $remote = '{0}@{1}:{2}' -f $SshUser, $SshHost, $RemotePath
        & scp.exe '-i' $SshKeyPath '-o' 'BatchMode=yes' '-o' 'StrictHostKeyChecking=yes' $remote $temporary
        if ($LASTEXITCODE -ne 0) { Fail "SCP terminó con código $LASTEXITCODE." }
        $downloadHash = Get-Hash $temporary
        if ($downloadHash -ne $Sha256Esperado.ToLowerInvariant()) {
            Remove-Item -LiteralPath $temporary -Force
            Fail 'El SHA-256 descargado no coincide con el hash esperado; el archivo temporal fue eliminado.'
        }
        Move-Item -LiteralPath $temporary -Destination $destinationFull
        Write-Host "Descarga verificada: $destinationFull" -ForegroundColor Green
    }
    finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
    }
}

if ($GoogleDriveRemote -or $GoogleDrivePath) {
    if (-not $ConfirmarGoogleDrive) {
        Fail 'Copia a Google Drive bloqueada: agregue -ConfirmarGoogleDrive después de confirmar el remote privado.'
    }
    if ([string]::IsNullOrWhiteSpace($GoogleDriveRemote) -or [string]::IsNullOrWhiteSpace($GoogleDrivePath)) {
        Fail 'Google Drive requiere -GoogleDriveRemote y -GoogleDrivePath.'
    }
    Require-Command 'rclone.exe'
    $remoteTarget = '{0}:{1}' -f $GoogleDriveRemote, $GoogleDrivePath
    & rclone.exe copyto $destinationFull $remoteTarget --no-traverse
    if ($LASTEXITCODE -ne 0) { Fail "rclone terminó con código $LASTEXITCODE." }
    & rclone.exe check $destinationFull $remoteTarget --one-way
    if ($LASTEXITCODE -ne 0) { Fail 'La verificación de Google Drive falló.' }
    Write-Host 'Copia privada en Google Drive verificada por rclone.' -ForegroundColor Green
}

Write-Host 'Resultado: respaldo externo existente y SHA-256 comprobado.' -ForegroundColor Green
Write-Host ('SHA-256: {0}' -f (Get-Hash $destinationFull))
