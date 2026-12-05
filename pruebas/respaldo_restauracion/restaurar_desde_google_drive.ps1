$ErrorActionPreference = 'Stop'

$secretos = Join-Path $env:LOCALAPPDATA 'SINAC\Secrets'
$carpetaRespaldo = Join-Path $HOME 'Downloads\Recuperacion_Externa_SINAC'
$nombreRespaldo = 'pg_sinac_2026-12-02T04-25-25-769Z'
$scriptRestauracion = Join-Path $PSScriptRoot 'restauracion_postgresql.js'

function Leer-SecretoDPAPI {
    param([string]$Nombre)

    $ruta = Join-Path $secretos $Nombre
    if (-not (Test-Path -LiteralPath $ruta)) {
        throw "No se encontro el archivo DPAPI: $Nombre"
    }

    $protegido = (Get-Content -LiteralPath $ruta -Raw).Trim()
    $seguro = ConvertTo-SecureString $protegido
    $bstr = [IntPtr]::Zero

    try {
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    }
    finally {
        if ($bstr -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        }
    }
}

try {
    foreach ($extension in @('.dump.enc', '.sha256')) {
        $ruta = Join-Path $carpetaRespaldo ($nombreRespaldo + $extension)
        if (-not (Test-Path -LiteralPath $ruta -PathType Leaf)) {
            throw "Falta el archivo descargado: $ruta"
        }
    }

    if (-not (Test-Path -LiteralPath $scriptRestauracion)) {
        throw 'No se encontro restauracion_postgresql.js'
    }

    $node = (Get-Command node.exe -ErrorAction Stop).Source

    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue

    $env:DB_HOST = '127.0.0.1'
    $env:DB_PORT = '15432'
    $env:DB_DATABASE = 'sinac_lab_test_v_entregable'
    $env:DB_RESTORE_DATABASE = 'sinac_lab_restore_google_drive'
    $env:DB_USERNAME = 'postgres'
    $env:DB_PASSWORD = Leer-SecretoDPAPI 'postgres_password.dpapi'
    $env:BACKUP_PASSPHRASE = Leer-SecretoDPAPI 'backup_passphrase.dpapi'
    $env:BACKUP_DIR = $carpetaRespaldo
    $env:PG_BIN_DIR = 'C:\Program Files\PostgreSQL\18\bin'
    $env:SINAC_RESTORE_LAB_AUTHORIZED = '1'

    Write-Host 'Iniciando restauracion aislada desde copia descargada de Google Drive...'
    & $node $scriptRestauracion

    if ($LASTEXITCODE -ne 0) {
        throw "La restauracion fallo con codigo $LASTEXITCODE"
    }
}
finally {
    @(
        'DB_HOST', 'DB_PORT', 'DB_DATABASE',
        'DB_RESTORE_DATABASE', 'DB_USERNAME', 'DB_PASSWORD',
        'BACKUP_PASSPHRASE', 'BACKUP_DIR', 'PG_BIN_DIR',
        'SINAC_RESTORE_LAB_AUTHORIZED', 'DATABASE_URL'
    ) | ForEach-Object {
        Remove-Item "Env:$_" -ErrorAction SilentlyContinue
    }
}
