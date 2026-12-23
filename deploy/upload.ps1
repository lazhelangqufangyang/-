# 练 · FITPLAN 上传发布（在 Windows 本机执行）
#
# 用法：
#   .\deploy\upload.ps1
#   .\deploy\upload.ps1 -Server root@47.94.53.86 -SkipBuild
#
# 做的事：构建 dist 与 jar → scp 到服务器 → 重启后端
param(
    [string]$Server = "root@47.94.53.86",
    [string]$Key = "",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Push-Location $Root
try {
    if (-not $SkipBuild) {
        Write-Host "==> 构建前端" -ForegroundColor Cyan
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "前端构建失败" }

        Write-Host "==> 构建后端 jar" -ForegroundColor Cyan
        $mvnCmd = "D:\Tools\apache-maven-3.9.16\bin\mvn.cmd"
        if (Test-Path $mvnCmd) {
            & $mvnCmd -f backend/pom.xml -s backend/settings.xml -DskipTests package
        } else {
            npm run api:build
        }
        if ($LASTEXITCODE -ne 0) { throw "后端构建失败" }
    }

    if (-not (Test-Path "dist/index.html")) { throw "dist/index.html 不存在，先构建" }
    if (-not (Test-Path "backend/target/fitplan-api.jar")) { throw "jar 不存在，先构建" }

    $scp = @("scp", "-r")
    if ($Key) { $scp += @("-i", $Key) }

    Write-Host "==> 上传前端产物" -ForegroundColor Cyan
    & $scp[0] @($scp[1..($scp.Count-1)]) "dist/*" "${Server}:/opt/fitplan/dist/"

    Write-Host "==> 上传 jar" -ForegroundColor Cyan
    & $scp[0] @($scp[1..($scp.Count-1)]) "backend/target/fitplan-api.jar" "${Server}:/opt/fitplan/"

    Write-Host "==> 上传 server/（.env 与 schema.sql）" -ForegroundColor Cyan
    & $scp[0] @($scp[1..($scp.Count-1)]) "server/.env" "${Server}:/opt/fitplan/server/.env"
    & $scp[0] @($scp[1..($scp.Count-1)]) "server/schema.sql" "${Server}:/opt/fitplan/server/schema.sql"

    Write-Host "==> 重启服务" -ForegroundColor Cyan
    ssh $Server "chown -R fitplan:fitplan /opt/fitplan && systemctl restart fitplan-api && sleep 4 && systemctl is-active fitplan-api && curl -s http://127.0.0.1:8787/api/health"

    Write-Host "`n完成。打开 http://47.94.53.86 查看。" -ForegroundColor Green
}
finally {
    Pop-Location
}
