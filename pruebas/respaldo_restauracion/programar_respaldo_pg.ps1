# Script de automatización local PostgreSQL — responsable original: Royner Gutiérrez Ugalde

param(
    [switch]$PrepararSecretos,
    [switch]$RegistrarTarea,
    [switch]$ConfirmarRegistro,
    [switch]$EjecutarAhora,
    [switch]$VerificarUltimoResultado,
    [string]$BaseLaboratorio = 'sinac_lab_test_v_entregable',
    [string]$DestinoRespaldos = (Join-Path $env:USERPROFILE 'Respaldos_Laboratorio_SINAC_PG'),
    [string]$HoraDiaria = '02:00',
    [Nullable[datetime]]$DesdeFecha = $null
)

$ErrorActionPreference = 'Stop'

$PSScriptRootAbsolute = (Resolve-Path $PSScriptRoot).Path
$ProyectoRoot = (Resolve-Path (Join-Path $PSScriptRootAbsolute '..\..')).Path
$ScriptRespaldo = Join-Path $PSScriptRootAbsolute 'respaldo_postgresql.js'
$DirectorioSecretos = Join-Path $env:LOCALAPPDATA 'SINAC\Secrets'
$ArchivoPasswordPG = Join-Path $DirectorioSecretos 'postgres_password.dpapi'
$ArchivoPassphrase = Join-Path $DirectorioSecretos 'backup_passphrase.dpapi'
$ArchivoEstadoTarea = Join-Path $PSScriptRootAbsolute 'ultimo_resultado_tarea_pg.json'
$NombreTarea = 'SINAC_Respaldo_Automatico_PostgreSQL_Laboratorio'
$HostLaboratorio = '127.0.0.1'
$PuertoLaboratorio = '15432'
$PgBinDirDefault = 'C:\Program Files\PostgreSQL\18\bin'

function Assert-Laboratorio {
    if ($BaseLaboratorio -notmatch '^sinac_lab_test_[a-z0-9_]+$') {
        throw 'Base bloqueada: use una base cuyo nombre siga sinac_lab_test_*.'
    }
    if ($HoraDiaria -notmatch '^([01]\d|2[0-3]):[0-5]\d$') {
        throw 'HoraDiaria inválida: use formato HH:mm de 24 horas (ejemplo 02:00).'
    }
}

function Resolve-NodeExecutable {
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd -and (Test-Path -LiteralPath $cmd.Source)) {
        return $cmd.Source
    }
    $fallback = 'C:\Program Files\nodejs\node.exe'
    if (Test-Path -LiteralPath $fallback) {
        return $fallback
    }
    throw 'No se encontró node.exe en PATH ni en C:\Program Files\nodejs\node.exe.'
}

function Assert-StrictOwnerAcl {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [bool]$EsDirectorio = $false
    )

    if (-not (Test-Path -LiteralPath $Path)) {
        throw ('No existe la ruta protegida para verificar permisos: {0}' -f $Path)
    }

    $currentUserSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $itemInfo = if ($EsDirectorio) {
        New-Object System.IO.DirectoryInfo($Path)
    }
    else {
        New-Object System.IO.FileInfo($Path)
    }

    # Consultar únicamente DACL (Access) sin leer ni modificar SACL/Auditoría
    $acl = $itemInfo.GetAccessControl([System.Security.AccessControl.AccessControlSections]::Access)
    if (-not $acl.AreAccessRulesProtected) {
        throw ('La ruta "{0}" mantiene herencia de permisos habilitada (IsInherited debe ser False).' -f $Path)
    }

    $rules = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))
    if ($rules.Count -eq 0) {
        throw ('La ruta "{0}" no tiene reglas DACL explícitas aplicadas.' -f $Path)
    }

    $tieneFullControlUsuario = $false
    foreach ($r in $rules) {
        if ($r.IsInherited) {
            throw ('La ruta "{0}" conserva una regla heredada no permitida.' -f $Path)
        }
        if ($r.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow) {
            throw ('La ruta "{0}" contiene una regla de denegación inesperada.' -f $Path)
        }
        if ($r.IdentityReference -ne $currentUserSid) {
            throw ('La ruta "{0}" otorga acceso a una identidad distinta a la cuenta actual ({1}).' -f $Path, $r.IdentityReference.Value)
        }

        $hasFull = ($r.FileSystemRights -band [System.Security.AccessControl.FileSystemRights]::FullControl) -eq [System.Security.AccessControl.FileSystemRights]::FullControl
        if ($hasFull) {
            if ($EsDirectorio) {
                $expectedInheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
                if (($r.InheritanceFlags -band $expectedInheritance) -eq $expectedInheritance) {
                    $tieneFullControlUsuario = $true
                }
            }
            else {
                $tieneFullControlUsuario = $true
            }
        }
    }

    if (-not $tieneFullControlUsuario) {
        throw ('La ruta "{0}" no tiene la regla FullControl requerida para la cuenta actual.' -f $Path)
    }
}

function Set-StrictOwnerAcl {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [bool]$EsDirectorio = $false
    )

    $currentUserSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $itemInfo = if ($EsDirectorio) {
        New-Object System.IO.DirectoryInfo($Path)
    }
    else {
        New-Object System.IO.FileInfo($Path)
    }

    # Leer y modificar únicamente la DACL (Access) evita requerir SeSecurityPrivilege (SACL)
    $acl = $itemInfo.GetAccessControl([System.Security.AccessControl.AccessControlSections]::Access)
    $acl.SetAccessRuleProtection($true, $false)

    $existingRules = @($acl.GetAccessRules($true, $false, [System.Security.Principal.SecurityIdentifier]))
    foreach ($sid in ($existingRules | ForEach-Object { $_.IdentityReference } | Select-Object -Unique)) {
        [void]$acl.PurgeAccessRules($sid)
    }

    if ($EsDirectorio) {
        $inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
        $propagation = [System.Security.AccessControl.PropagationFlags]::None
        $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
            $currentUserSid,
            [System.Security.AccessControl.FileSystemRights]::FullControl,
            $inheritance,
            $propagation,
            [System.Security.AccessControl.AccessControlType]::Allow
        )
    }
    else {
        $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
            $currentUserSid,
            [System.Security.AccessControl.FileSystemRights]::FullControl,
            [System.Security.AccessControl.AccessControlType]::Allow
        )
    }

    $acl.SetAccessRule($rule)
    $itemInfo.SetAccessControl($acl)

    Assert-StrictOwnerAcl -Path $Path -EsDirectorio $EsDirectorio
}

function New-ProtectedSecretFolder {
    if (-not (Test-Path -LiteralPath $DirectorioSecretos)) {
        New-Item -ItemType Directory -Force -Path $DirectorioSecretos -ErrorAction Stop | Out-Null
    }
    Set-StrictOwnerAcl -Path $DirectorioSecretos -EsDirectorio $true
}

function Save-DpapiSecret {
    param([string]$PathDestino, [string]$Descripcion)

    $secure = Read-Host $Descripcion -AsSecureString
    if (-not $secure -or $secure.Length -eq 0) {
        throw 'El secreto no puede estar vacío.'
    }

    try {
        New-ProtectedSecretFolder
        # ConvertFrom-SecureString sin -Key cifra con Windows DPAPI ligado únicamente al usuario actual (CurrentUser)
        ConvertFrom-SecureString -SecureString $secure | Set-Content -Path $PathDestino -Encoding ASCII -ErrorAction Stop
        Set-StrictOwnerAcl -Path $PathDestino -EsDirectorio $false
    }
    finally {
        $secure.Dispose()
    }
}

function Read-DpapiSecret {
    param([string]$PathOrigen)

    if (-not (Test-Path -LiteralPath $PathOrigen)) {
        throw 'Falta el secreto protegido. Ejecutar primero -PrepararSecretos.'
    }

    $protected = (Get-Content -LiteralPath $PathOrigen -Raw).Trim()
    if ([string]::IsNullOrWhiteSpace($protected)) {
        throw 'El archivo de secreto DPAPI está vacío.'
    }

    try {
        $secure = ConvertTo-SecureString $protected
    }
    catch {
        throw 'No se pudo descifrar el secreto con DPAPI; verifique que la tarea se ejecute con la misma cuenta Windows que ejecutó -PrepararSecretos.'
    }

    $bstr = [IntPtr]::Zero
    try {
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    }
    finally {
        if ($bstr -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        }
        $secure.Dispose()
    }
}

function Write-TaskExecutionRecord {
    param(
        [int]$ExitCode,
        [string]$TimestampIso,
        [string]$DetalleError = ''
    )

    $record = [ordered]@{
        timestamp                         = $TimestampIso
        exitCode                          = $ExitCode
        modoAutomatico                    = $true
        argumentoNode                     = '--auto'
        cuentaWindows                     = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
        host                              = $HostLaboratorio
        port                              = $PuertoLaboratorio
        baseLaboratorio                   = $BaseLaboratorio
        destinoRespaldos                  = $DestinoRespaldos
        entorno                           = 'LABORATORIO_LOCAL'
        almacenamientoExternoIndependiente = $false
        pendienteProduccion               = $true
    }
    if (-not [string]::IsNullOrWhiteSpace($DetalleError)) {
        $record['errorResumen'] = $DetalleError
    }

    ($record | ConvertTo-Json -Depth 4) | Set-Content -Path $ArchivoEstadoTarea -Encoding UTF8
}

function Get-ScheduledTaskStatusSafe {
    param([string]$TaskName)

    $resultado = [ordered]@{
        TareaRegistrada     = $false
        EstadoTarea         = 'No registrada todavía'
        UltimaEjecucion     = $null
        UltimoCodigoTarea   = $null
        ProximaEjecucion    = $null
        CuentaConfigurada   = $null
    }

    try {
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
        $info = Get-ScheduledTaskInfo -TaskName $TaskName -ErrorAction Stop
        $resultado.TareaRegistrada = $true
        $resultado.EstadoTarea = [string]$task.State
        $resultado.UltimaEjecucion = if ($info.LastRunTime -and $info.LastRunTime.Year -gt 1900) { $info.LastRunTime.ToString('o') } else { 'Nunca ejecutada' }
        $resultado.UltimoCodigoTarea = $info.LastTaskResult
        $resultado.ProximaEjecucion = if ($info.NextRunTime -and $info.NextRunTime.Year -gt 1900) { $info.NextRunTime.ToString('o') } else { $null }
        $resultado.CuentaConfigurada = $task.Principal.UserId
        return [PSCustomObject]$resultado
    }
    catch {
        # Fallback con schtasks.exe /Query si CIM/ScheduledTasks no está disponible en la sesión actual
        $prevEap = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $rawOut = & schtasks.exe /Query /TN $TaskName /FO LIST /V 2>$null
            if ($LASTEXITCODE -eq 0) {
                $resultado.TareaRegistrada = $true
                foreach ($line in $rawOut) {
                    if ($line -match '^(Status|Estado):\s*(.+)$') { $resultado.EstadoTarea = $Matches[2].Trim() }
                    elseif ($line -match '^(Last Run Time|Hora de última ejecución):\s*(.+)$') { $resultado.UltimaEjecucion = $Matches[2].Trim() }
                    elseif ($line -match '^(Last Result|Último resultado):\s*(.+)$') { $resultado.UltimoCodigoTarea = $Matches[2].Trim() }
                    elseif ($line -match '^(Next Run Time|Hora de próxima ejecución):\s*(.+)$') { $resultado.ProximaEjecucion = $Matches[2].Trim() }
                    elseif ($line -match '^(Run As User|Ejecutar como usuario):\s*(.+)$') { $resultado.CuentaConfigurada = $Matches[2].Trim() }
                }
            }
        }
        finally {
            $ErrorActionPreference = $prevEap
        }
        return [PSCustomObject]$resultado
    }
}

try {
    Assert-Laboratorio

    if ($PrepararSecretos) {
        Write-Host 'Configure los secretos en solicitudes privadas; no se escribirán en código, argumentos de schtasks ni registros.' -ForegroundColor Cyan
        Save-DpapiSecret -PathDestino $ArchivoPasswordPG -Descripcion 'Contraseña PostgreSQL del laboratorio'
        Save-DpapiSecret -PathDestino $ArchivoPassphrase -Descripcion 'Clave AES-256-GCM del respaldo'

        # Verificación final de DACL antes de informar éxito
        Assert-StrictOwnerAcl -Path $DirectorioSecretos -EsDirectorio $true
        Assert-StrictOwnerAcl -Path $ArchivoPasswordPG -EsDirectorio $false
        Assert-StrictOwnerAcl -Path $ArchivoPassphrase -EsDirectorio $false

        Write-Host ('Secretos protegidos con Windows DPAPI y DACL verificada para la cuenta actual en: {0}' -f $DirectorioSecretos) -ForegroundColor Green
        exit 0
    }

    if ($EjecutarAhora) {
        $inicioIso = (Get-Date).ToUniversalTime().ToString('o')
        $exitCode = 1
        $pgPassword = $null
        $backupPassphrase = $null

        try {
            $pgPassword = Read-DpapiSecret -PathOrigen $ArchivoPasswordPG
            $backupPassphrase = Read-DpapiSecret -PathOrigen $ArchivoPassphrase
            $node = Resolve-NodeExecutable

            # Aislar completamente de variables residuales (ej. Git Bash o DATABASE_URL)
            Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
            $env:DB_HOST = $HostLaboratorio
            $env:DB_PORT = $PuertoLaboratorio
            $env:DB_DATABASE = $BaseLaboratorio
            $env:DB_USERNAME = 'postgres'
            $env:DB_PASSWORD = $pgPassword
            $env:BACKUP_PASSPHRASE = $backupPassphrase
            $env:BACKUP_DIR = $DestinoRespaldos
            $env:PG_BIN_DIR = $PgBinDirDefault

            & $node $ScriptRespaldo --auto
            if ($null -ne $LASTEXITCODE) {
                $exitCode = [int]$LASTEXITCODE
            }
            else {
                $exitCode = 0
            }

            Write-TaskExecutionRecord -ExitCode $exitCode -TimestampIso $inicioIso
        }
        catch {
            $exitCode = 1
            Write-TaskExecutionRecord -ExitCode $exitCode -TimestampIso $inicioIso -DetalleError $_.Exception.Message
            throw
        }
        finally {
            $pgPassword = $null
            $backupPassphrase = $null
            Remove-Item Env:DB_PASSWORD, Env:BACKUP_PASSPHRASE, Env:PGPASSWORD -ErrorAction SilentlyContinue
            Remove-Item Env:DB_HOST, Env:DB_PORT, Env:DB_DATABASE, Env:DB_USERNAME -ErrorAction SilentlyContinue
            Remove-Item Env:BACKUP_DIR, Env:PG_BIN_DIR -ErrorAction SilentlyContinue
        }

        exit $exitCode
    }

    if ($VerificarUltimoResultado) {
        $estadoTarea = Get-ScheduledTaskStatusSafe -TaskName $NombreTarea

        $estadoScript = $null
        if (Test-Path -LiteralPath $ArchivoEstadoTarea) {
            $estadoScript = Get-Content -LiteralPath $ArchivoEstadoTarea -Raw | ConvertFrom-Json
        }

        $manifiesto = Join-Path $PSScriptRootAbsolute 'ultimo_respaldo_pg.json'
        if (-not (Test-Path -LiteralPath $manifiesto)) {
            throw 'No existe ultimo_respaldo_pg.json todavía.'
        }

        $meta = Get-Content -LiteralPath $manifiesto -Raw | ConvertFrom-Json
        $encPath = Join-Path $DestinoRespaldos $meta.encryptedFileName
        $shaPath = Join-Path $DestinoRespaldos $meta.hashFileName

        if (-not (Test-Path -LiteralPath $encPath)) {
            throw 'No existe el archivo .dump.enc registrado en el manifiesto.'
        }
        if (-not (Test-Path -LiteralPath $shaPath)) {
            throw 'No existe el archivo .sha256 registrado en el manifiesto.'
        }

        $hash = (Get-FileHash -LiteralPath $encPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $coincideManifiesto = $hash -eq $meta.sha256Encrypted.ToLowerInvariant()

        $shaSidecarRaw = Get-Content -LiteralPath $shaPath -Raw
        $coincideSidecar = $false
        if ($shaSidecarRaw -match '(?m)^SHA256_ENCRYPTED=([0-9a-fA-F]{64})\s+(.+)$') {
            $coincideSidecar = ($Matches[1].ToLowerInvariant() -eq $hash) -and ($Matches[2].Trim() -eq $meta.encryptedFileName)
        }

        $esNuevo = $null
        if ($null -ne $DesdeFecha) {
            $fechaRespaldo = [datetime]::Parse($meta.timestamp).ToUniversalTime()
            $esNuevo = $fechaRespaldo -ge $DesdeFecha.Value.ToUniversalTime()
        }

        Write-Host '=== RESULTADOS DE LABORATORIO LOCAL ===' -ForegroundColor Cyan
        [PSCustomObject]@{
            TareaRegistrada          = $estadoTarea.TareaRegistrada
            EstadoTarea              = $estadoTarea.EstadoTarea
            UltimaEjecucionTarea     = $estadoTarea.UltimaEjecucion
            UltimoCodigoTarea        = $estadoTarea.UltimoCodigoTarea
            UltimoCodigoScript       = if ($estadoScript) { $estadoScript.exitCode } else { $meta.codigoSalida }
            FechaHoraUltimaEjecucion = if ($estadoScript) { $estadoScript.timestamp } else { $meta.timestamp }
            FechaHoraRespaldo        = $meta.timestamp
            ModoEjecucion            = $meta.modoEjecucion
            ArchivoDumpEnc           = $meta.encryptedFileName
            ArchivoSha256            = $meta.hashFileName
            HashSHA256               = $hash
            HashCoincideManifiesto   = $coincideManifiesto
            HashCoincideSidecar      = $coincideSidecar
            EsRespaldoNuevo          = $esNuevo
            BaseLaboratorio          = $meta.sourceDatabase
            HostPuerto               = ('{0}:{1}' -f $HostLaboratorio, $PuertoLaboratorio)
            DestinoLocal             = $DestinoRespaldos
            TamanoBytes              = (Get-Item -LiteralPath $encPath).Length
        } | Format-List

        Write-Host '=== REQUISITOS PENDIENTES (FUERA DE LABORATORIO) ===' -ForegroundColor Yellow
        Write-Host '- Almacenamiento externo independiente: PENDIENTE (la ruta actual es carpeta local en C:\).'
        Write-Host '- Entorno de producción: PENDIENTE (bloqueado explícitamente; requiere credenciales y aprobación).'

        if (-not $coincideManifiesto -or -not $coincideSidecar) {
            exit 1
        }
        if ($null -ne $esNuevo -and -not $esNuevo) {
            Write-Error 'El archivo .dump.enc no es posterior a la fecha indicada en -DesdeFecha.'
            exit 1
        }
        exit 0
    }

    if ($RegistrarTarea) {
        if (-not $ConfirmarRegistro) {
            throw 'Registro bloqueado: vuelva a ejecutar con -ConfirmarRegistro solo después de aprobarlo.'
        }

        if (-not (Test-Path -LiteralPath $ArchivoPasswordPG) -or -not (Test-Path -LiteralPath $ArchivoPassphrase)) {
            throw 'Registre primero los secretos con -PrepararSecretos.'
        }

        $null = Resolve-NodeExecutable
        if (-not (Test-Path -LiteralPath $ScriptRespaldo)) {
            throw ('No se encontró el script de respaldo: {0}' -f $ScriptRespaldo)
        }

        $powershellExe = (Get-Command powershell.exe -ErrorAction Stop).Source
        $usuarioActual = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
        $argumentos = ('-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}" -EjecutarAhora -BaseLaboratorio "{1}" -DestinoRespaldos "{2}"' -f $PSCommandPath, $BaseLaboratorio, $DestinoRespaldos)

        $escUsuario = [Security.SecurityElement]::Escape($usuarioActual)
        $escComando = [Security.SecurityElement]::Escape($powershellExe)
        $escArgs = [Security.SecurityElement]::Escape($argumentos)
        $escWorkDir = [Security.SecurityElement]::Escape($ProyectoRoot)
        $startBoundary = (Get-Date).Date.Add([timespan]::ParseExact($HoraDiaria, 'hh\:mm', $null)).ToString('yyyy-MM-ddTHH:mm:ss')

        # XML evita el truncamiento de comillas de PowerShell 5.1 en rutas con espacios y no almacena contraseñas
        $taskXml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.3" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Author>$escUsuario</Author>
    <Description>Respaldo automático diario de laboratorio PostgreSQL SINAC (DPAPI CurrentUser, --auto, sin secretos en texto claro).</Description>
  </RegistrationInfo>
  <Triggers>
    <CalendarTrigger>
      <StartBoundary>$startBoundary</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByDay>
        <DaysInterval>1</DaysInterval>
      </ScheduleByDay>
    </CalendarTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>$escUsuario</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT30M</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>$escComando</Command>
      <Arguments>$escArgs</Arguments>
      <WorkingDirectory>$escWorkDir</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
"@

        $xmlTemp = Join-Path $env:TEMP ('sinac_task_{0}.xml' -f ([guid]::NewGuid().ToString('N')))
        try {
            Set-Content -Path $xmlTemp -Value $taskXml -Encoding Unicode
            & schtasks.exe /Create /TN $NombreTarea /XML $xmlTemp /F
            if ($LASTEXITCODE -ne 0) {
                throw 'schtasks no pudo registrar la tarea.'
            }
        }
        finally {
            Remove-Item -LiteralPath $xmlTemp -Force -ErrorAction SilentlyContinue
        }

        Write-Host 'Tarea registrada correctamente para la cuenta actual (sin secretos en argumentos ni XML).' -ForegroundColor Green
        exit 0
    }

    Write-Host '=== AUTOMATIZACIÓN DE RESPALDO POSTGRESQL (LABORATORIO) ===' -ForegroundColor Cyan
    Write-Host '1. Preparar secretos DPAPI:   .\pruebas\respaldo_restauracion\programar_respaldo_pg.ps1 -PrepararSecretos'
    Write-Host '2. Verificar resultado:       .\pruebas\respaldo_restauracion\programar_respaldo_pg.ps1 -VerificarUltimoResultado'
    Write-Host '3. Registrar tarea (cuando se apruebe): .\pruebas\respaldo_restauracion\programar_respaldo_pg.ps1 -RegistrarTarea -ConfirmarRegistro'
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}
