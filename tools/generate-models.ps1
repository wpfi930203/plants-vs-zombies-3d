param(
  [string[]]$Keys = @(),
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

$node = 'C:\Users\fiona\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
$cli = 'C:\Users\fiona\.dsh\profiles\desktop\node_modules\meshy-cli\dist\index.js'
if (-not (Test-Path $cli)) { throw "Meshy CLI not found: $cli" }

$man = Get-Content (Join-Path $PSScriptRoot 'model-prompts.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$targets = $man.models
if ($Keys.Count -gt 0) {
  $targets = @($man.models | Where-Object { $Keys -contains $_.key })
}
if ($targets.Count -eq 0) { throw "No model matches the given keys." }

$logs = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null

# Native stderr must go to a file: with 2>&1 plus ErrorActionPreference=Stop
# PowerShell turns it into a terminating error before we can read the JSON.
function Invoke-Meshy {
  param([string[]]$CliArgs)
  $errFile = Join-Path $env:TEMP ("meshy-err-" + [guid]::NewGuid().ToString('N') + ".txt")
  $out = & $node $cli @CliArgs 2>$errFile | Out-String
  $err = ''
  if (Test-Path $errFile) {
    $err = (Get-Content $errFile -Raw) -as [string]
    Remove-Item $errFile -Force -ErrorAction SilentlyContinue
  }
  if ([string]::IsNullOrWhiteSpace($out)) {
    throw ("meshy CLI failed: " + $err.Trim())
  }
  try {
    return ($out | ConvertFrom-Json)
  } catch {
    throw ("meshy CLI output was not JSON. stderr: " + $err.Trim())
  }
}

Write-Host "checking balance ..." -ForegroundColor Cyan
$bal = Invoke-Meshy -CliArgs @('balance', '--format', 'json', '--no-update-check')
Write-Host ("balance: {0} credits" -f $bal.result.balance)

$failed = @()

foreach ($m in $targets) {
  $outFile = Join-Path $root $m.file
  if ((Test-Path $outFile) -and -not $Force) {
    Write-Host ("[skip] {0} already exists" -f $m.key) -ForegroundColor DarkGray
    continue
  }

  $prompt = "{0}: {1}" -f $man.style, $m.prompt
  Write-Host ""
  Write-Host ("[1/3 preview] {0}" -f $m.key) -ForegroundColor Yellow

  try {
    $prev = Invoke-Meshy -CliArgs @(
      'text-to-3d', 'create', '--mode', 'preview', '--prompt', $prompt,
      '--model-type', 'smart-topology', '--target-polycount', "$($m.target_polycount)",
      '--target-formats', 'glb', '--async', '--format', 'json', '--no-update-check'
    )
    $previewId = $prev.result.submission.task_id
    Write-Host ("  preview task = {0}" -f $previewId)
    Invoke-Meshy -CliArgs @('text-to-3d', 'wait', $previewId, '--timeout', '900', '--format', 'json', '--no-update-check') | Out-Null

    Write-Host ("[2/3 refine] {0}" -f $m.key) -ForegroundColor Yellow
    $ref = Invoke-Meshy -CliArgs @(
      'text-to-3d', 'create', '--mode', 'refine', '--preview-task-id', $previewId,
      '--texture-resolution', '2k', '--target-formats', 'glb',
      '--async', '--format', 'json', '--no-update-check'
    )
    $refineId = $ref.result.submission.task_id
    Write-Host ("  refine task = {0}" -f $refineId)
    Invoke-Meshy -CliArgs @('text-to-3d', 'wait', $refineId, '--timeout', '900', '--format', 'json', '--no-update-check') | Out-Null

    Write-Host ("[3/3 download] -> {0}" -f $m.file) -ForegroundColor Yellow
    Invoke-Meshy -CliArgs @(
      'text-to-3d', 'get', $refineId, '-o', $m.file,
      '--workspace', $root, '--format', 'json', '--no-update-check'
    ) | Out-Null

    if (Test-Path $outFile) {
      Write-Host ("[done] {0}" -f $m.key) -ForegroundColor Green
    } else {
      throw "download finished but the file is missing"
    }
  } catch {
    $msg = $_.Exception.Message
    Write-Host ("[fail] {0}: {1}" -f $m.key, $msg) -ForegroundColor Red
    $failed += $m.key
    if ($msg -match '402|free plan|plan_upgrade_required') {
      Write-Host "-> the Meshy account is on the free plan, which cannot create tasks." -ForegroundColor Red
      Write-Host "-> upgrade at https://meshy.cn/settings/subscription and run this script again." -ForegroundColor Red
      break
    }
  }
}

Write-Host ""
if ($failed.Count -gt 0) {
  Write-Host ("failed: {0}" -f ($failed -join ', ')) -ForegroundColor Red
  exit 1
}
Write-Host "all done. refresh the game page to load the models." -ForegroundColor Green
