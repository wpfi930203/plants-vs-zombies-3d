# 把 assets/models 里的原始 GLB（几十 MB）压成网页可用的版本。
# 原文件移到 assets/models_src/，压缩版放回 assets/models/。
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$node = 'C:\Users\fiona\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
$cli = 'node_modules\@gltf-transform\cli\bin\cli.js'
if (-not (Test-Path $cli)) { throw "gltf-transform not installed: $cli" }

New-Item -ItemType Directory -Force assets\models_src, .tmp | Out-Null

$files = Get-ChildItem 'assets\models\*.glb' -File
foreach ($f in $files) {
  $src = Join-Path 'assets\models_src' $f.Name
  if (Test-Path $src) {
    Write-Host ("[skip] {0} already has a source copy" -f $f.Name) -ForegroundColor DarkGray
    continue
  }
  if ($f.Length -lt 2MB) {
    Write-Host ("[skip] {0} already small ({1:N0} KB)" -f $f.Name, ($f.Length / 1KB)) -ForegroundColor DarkGray
    continue
  }

  $tmp = Join-Path '.tmp' $f.Name
  Write-Host ("[optimize] {0} ({1:N1} MB)" -f $f.Name, ($f.Length / 1MB)) -ForegroundColor Yellow
  & $node $cli optimize $f.FullName $tmp --texture-size 1024 --texture-compress webp --simplify-ratio 0.012 --simplify-error 0.001 --compress quantize 2>&1 | Select-Object -Last 2
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $tmp)) {
    Write-Host ("[fail] {0}" -f $f.Name) -ForegroundColor Red
    continue
  }
  Move-Item $f.FullName $src -Force
  Move-Item $tmp $f.FullName -Force
  Write-Host ("[done] {0} -> {1:N0} KB" -f $f.Name, ((Get-Item $f.FullName).Length / 1KB)) -ForegroundColor Green
}
Write-Host "all done"
