# Start a local static server and open the game in the browser.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$port = 8123
$python = 'C:\Users\fiona\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
if (-not (Test-Path $python)) { $python = 'python' }

$busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
$server = Join-Path $PSScriptRoot 'tools\serve.py'
if (-not $busy) {
  if (Test-Path $server) {
    # 开发服务器：Cache-Control: no-store，改完代码普通刷新就生效
    Start-Process -FilePath $python -ArgumentList @($server, "$port") -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
  } else {
    Start-Process -FilePath $python -ArgumentList @('-m', 'http.server', "$port", '--bind', '127.0.0.1') -WindowStyle Hidden
  }
  Start-Sleep -Milliseconds 1200
}

Start-Process "http://127.0.0.1:$port/"
Write-Host "Game URL: http://127.0.0.1:$port/" -ForegroundColor Green
Write-Host "Stop server: Get-NetTCPConnection -LocalPort $port | ForEach-Object { Stop-Process -Id `$_.OwningProcess }" -ForegroundColor DarkGray
