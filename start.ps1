# Start a local static server and open the game in the browser.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$port = 8123
$python = 'C:\Users\fiona\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
if (-not (Test-Path $python)) { $python = 'python' }

$busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if (-not $busy) {
  Start-Process -FilePath $python -ArgumentList @('-m', 'http.server', "$port", '--bind', '127.0.0.1') -WindowStyle Hidden
  Start-Sleep -Milliseconds 900
}

Start-Process "http://127.0.0.1:$port/"
Write-Host "Game URL: http://127.0.0.1:$port/" -ForegroundColor Green
Write-Host "Stop server: Get-NetTCPConnection -LocalPort $port | ForEach-Object { Stop-Process -Id `$_.OwningProcess }" -ForegroundColor DarkGray
