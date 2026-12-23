# Create the fitplan MySQL database and its dedicated account, then verify the login.
# Reads the target values from server/.env, so .env stays the single source of truth.
# ASCII-only on purpose: Windows PowerShell 5.1 misreads UTF-8 without BOM.
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup-mysql.ps1
#
[CmdletBinding()]
param(
  [string]$EnvFile = (Join-Path (Split-Path -Parent $PSScriptRoot) 'server\.env'),
  [string]$RootUser = 'root',
  [string]$MysqlExe
)

$ErrorActionPreference = 'Stop'

function Fail([string]$msg) { Write-Host "[x] $msg" -ForegroundColor Red; exit 1 }
function Info([string]$msg) { Write-Host "[*] $msg" -ForegroundColor Cyan }
function Ok([string]$msg)   { Write-Host "[+] $msg" -ForegroundColor Green }

# --- 1. locate mysql.exe -----------------------------------------------------
if (-not $MysqlExe) {
  $candidates = @()
  Get-ChildItem 'C:\Program Files\MySQL\*\bin\mysql.exe' -ErrorAction SilentlyContinue | ForEach-Object { $candidates += $_.FullName }
  Get-ChildItem 'C:\Program Files (x86)\MySQL\*\bin\mysql.exe' -ErrorAction SilentlyContinue | ForEach-Object { $candidates += $_.FullName }
  $cmd = Get-Command mysql.exe -ErrorAction SilentlyContinue
  if ($cmd) { $candidates += $cmd.Source }
  $MysqlExe = $candidates | Select-Object -First 1
}
if (-not $MysqlExe -or -not (Test-Path -LiteralPath $MysqlExe)) {
  Fail "mysql.exe not found. Pass -MysqlExe 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'"
}
Info "mysql client: $MysqlExe"

# --- 2. read server/.env -----------------------------------------------------
if (-not (Test-Path -LiteralPath $EnvFile)) { Fail "env file not found: $EnvFile" }
$cfg = @{}
foreach ($line in Get-Content -LiteralPath $EnvFile -Encoding UTF8) {
  if ($line -match '^\s*#' -or $line -notmatch '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$') { continue }
  $k = $Matches[1]
  $v = $Matches[2].Trim()
  if ($v.Length -ge 2 -and (($v[0] -eq '"' -and $v[-1] -eq '"') -or ($v[0] -eq "'" -and $v[-1] -eq "'"))) {
    $v = $v.Substring(1, $v.Length - 2)
  }
  $cfg[$k] = $v
}
foreach ($k in 'MYSQL_DATABASE','MYSQL_USER','MYSQL_PASSWORD') {
  if (-not $cfg.ContainsKey($k) -or [string]::IsNullOrWhiteSpace($cfg[$k])) { Fail "server/.env is missing $k" }
}
$db   = $cfg['MYSQL_DATABASE']
$user = $cfg['MYSQL_USER']
$pass = $cfg['MYSQL_PASSWORD']
if ($user -eq 'root') { Fail "MYSQL_USER is root; use a dedicated account (the app does not need root)" }
Info "target: $user@127.0.0.1/$db"

# --- 3. ask for the root password, keep it out of the command line -----------
$sec = Read-Host -AsSecureString "MySQL root password (input is hidden)"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try {
  $rootPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if ([string]::IsNullOrEmpty($rootPass)) { Fail "empty root password" }

function ConvertTo-CnfValue([string]$v) { $v.Replace('\', '\\').Replace('"', '\"') }
function ConvertTo-SqlLiteral([string]$v) { $v.Replace('\', '\\').Replace("'", "''") }

$cnf = Join-Path ([IO.Path]::GetTempPath()) ("fitplan-my-{0}.cnf" -f ([guid]::NewGuid().ToString('N')))
$verifyCnf = Join-Path ([IO.Path]::GetTempPath()) ("fitplan-my-verify-{0}.cnf" -f ([guid]::NewGuid().ToString('N')))

try {
  "[client]`r`nuser=`"$RootUser`"`r`npassword=`"$(ConvertTo-CnfValue $rootPass)`"`r`n" |
    Set-Content -LiteralPath $cnf -Encoding ASCII -NoNewline

  $sqlPass = ConvertTo-SqlLiteral $pass
  $sqlUser = ConvertTo-SqlLiteral $user
  $sqlDb   = ConvertTo-SqlLiteral $db

  $sql = @"
CREATE DATABASE IF NOT EXISTS ``$sqlDb`` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$sqlUser'@'localhost' IDENTIFIED BY '$sqlPass';
ALTER USER '$sqlUser'@'localhost' IDENTIFIED BY '$sqlPass';
CREATE USER IF NOT EXISTS '$sqlUser'@'127.0.0.1' IDENTIFIED BY '$sqlPass';
ALTER USER '$sqlUser'@'127.0.0.1' IDENTIFIED BY '$sqlPass';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON ``$sqlDb``.* TO '$sqlUser'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON ``$sqlDb``.* TO '$sqlUser'@'127.0.0.1';
FLUSH PRIVILEGES;
"@

  Info "creating database and account ..."
  & $MysqlExe "--defaults-extra-file=$cnf" --protocol=TCP -h 127.0.0.1 -P 3306 -e $sql
  if ($LASTEXITCODE -ne 0) { Fail "mysql returned exit code $LASTEXITCODE (wrong root password, or the server is not reachable on 127.0.0.1:3306)" }

  # --- 4. verify with the new account ---------------------------------------
  "[client]`r`nuser=`"$(ConvertTo-CnfValue $user)`"`r`npassword=`"$(ConvertTo-CnfValue $pass)`"`r`n" |
    Set-Content -LiteralPath $verifyCnf -Encoding ASCII -NoNewline

  $probe = & $MysqlExe "--defaults-extra-file=$verifyCnf" --protocol=TCP -h 127.0.0.1 -P 3306 -N -B -e "SELECT CONCAT(DATABASE(), ' | ', CURRENT_USER(), ' | ', VERSION());"
  if ($LASTEXITCODE -ne 0) { Fail "the new account cannot log in; check the grant above" }
  Ok "login ok: $probe"
  Ok "database '$db' and account '$user' are ready"
  Write-Host ""
  Write-Host "next:" -ForegroundColor Yellow
  Write-Host "  npm run api:build     # build backend/target/fitplan-api.jar"
  Write-Host "  npm run api           # start the API, it creates the tables on first run"
  Write-Host "  curl http://127.0.0.1:8787/api/health   # expect db=up"
}
finally {
  Remove-Item -LiteralPath $cnf, $verifyCnf -Force -ErrorAction SilentlyContinue
  $rootPass = $null
}
