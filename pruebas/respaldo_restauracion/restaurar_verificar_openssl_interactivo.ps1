param(
  [Parameter(Mandatory = $true)]
  [string]$EncryptedPath,
  [Parameter(Mandatory = $true)]
  [string]$ExpectedSha256,
  [string]$OpenSslPath = 'C:\Program Files\Git\usr\bin\openssl.exe'
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $EncryptedPath -PathType Leaf)) {
  throw 'El archivo cifrado no existe.'
}
if (-not (Test-Path -LiteralPath $OpenSslPath -PathType Leaf)) {
  throw 'No se encontró OpenSSL en la ruta indicada.'
}

$actual = (Get-FileHash -LiteralPath $EncryptedPath -Algorithm SHA256).Hash.ToUpperInvariant()
if ($actual -ne $ExpectedSha256.ToUpperInvariant()) {
  throw 'El SHA-256 del archivo cifrado no coincide; se detiene la restauración.'
}

$root = Join-Path ([IO.Path]::GetTempPath()) ('sinac_restore_' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$gzipPath = Join-Path $root 'backup.sqlite.gz'
$sqlitePath = Join-Path $root 'backup.sqlite'

Write-Host "SHA-256 verificado: $actual"
Write-Host "Destino aislado: $root"
Write-Host 'OpenSSL solicitará la contraseña de forma interactiva; no se pasa por argumento ni se registra.'

# Sin -pass: OpenSSL solicita la contraseña en la consola interactiva.
& $OpenSslPath enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in $EncryptedPath -out $gzipPath
if ($LASTEXITCODE -ne 0) { throw 'OpenSSL no pudo descifrar el respaldo.' }

$inputStream = [IO.File]::OpenRead($gzipPath)
$gzip = [IO.Compression.GzipStream]::new($inputStream, [IO.Compression.CompressionMode]::Decompress)
$outputStream = [IO.File]::Create($sqlitePath)
try { $gzip.CopyTo($outputStream) }
finally {
  $outputStream.Dispose()
  $gzip.Dispose()
  $inputStream.Dispose()
}

@"
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.argv[2], { readOnly: true });
try {
  const integrity = db.prepare('PRAGMA integrity_check;').get().integrity_check;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(x => x.name);
  const hasReservations = tables.includes('reservaciones');
  const count = hasReservations ? Number(db.prepare('SELECT COUNT(*) AS total FROM reservaciones').get().total) : null;
  const uniqueCodes = hasReservations ? Number(db.prepare('SELECT COUNT(DISTINCT codigo_reserva) AS total FROM reservaciones').get().total) : null;
  console.log(JSON.stringify({ integrity, tables, hasReservations, reservationCount: count, uniqueReservationCodes: uniqueCodes }, null, 2));
  if (integrity !== 'ok' || !hasReservations) process.exitCode = 1;
} finally { db.close(); }
"@ | node --input-type=module - $sqlitePath
if ($LASTEXITCODE -ne 0) { throw 'La verificación SQLite falló.' }

Write-Host "Restauración y verificación completadas en $root; los datos no se muestran."
