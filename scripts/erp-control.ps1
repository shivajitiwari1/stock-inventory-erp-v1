<#
.SYNOPSIS
  Start / stop / status for the local Stock Inventory ERP stack (Windows, no cloud).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/erp-control.ps1 status
  powershell -ExecutionPolicy Bypass -File scripts/erp-control.ps1 start
  powershell -ExecutionPolicy Bypass -File scripts/erp-control.ps1 stop
#>
param(
  [ValidateSet('start', 'stop', 'status')]
  [string]$Action = 'status'
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$mysqld = 'C:\xampp\mysql\bin\mysqld.exe'
$mysqlIni = 'C:\xampp\mysql\my-erp.ini'

function Test-DbPort {
  return [bool](Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)
}

function Test-AppPort {
  return [bool](Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)
}

function Get-NextProcesses {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -match 'next' } |
    Select-Object -ExpandProperty ProcessId
}

switch ($Action) {
  'start' {
    if (-not (Test-DbPort)) {
      Write-Host 'Starting MariaDB (data-erp instance)...'
      Start-Process -FilePath $mysqld -ArgumentList "--defaults-file=$mysqlIni" -WindowStyle Hidden
      $waited = 0
      while (-not (Test-DbPort) -and $waited -lt 30) { Start-Sleep -Seconds 1; $waited++ }
    } else { Write-Host 'MariaDB already running on 127.0.0.1:3306' }

    if (-not (Test-AppPort)) {
      Write-Host 'Starting Next.js dev server...'
      Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'dev' -WorkingDirectory $projectRoot -WindowStyle Hidden
      $waited = 0
      while (-not (Test-AppPort) -and $waited -lt 120) { Start-Sleep -Seconds 2; $waited += 2 }
    } else { Write-Host 'App already running on 127.0.0.1:3000' }

    Write-Host ("Status: DB={0} App={1}  ->  http://localhost:3000" -f (Test-DbPort), (Test-AppPort))
  }
  'stop' {
    foreach ($procId in Get-NextProcesses) {
      Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
      Write-Host "Stopped Next.js process $procId"
    }
    if (Test-DbPort) {
      Get-Process mysqld -ErrorAction SilentlyContinue | Stop-Process -Force
      Write-Host 'Stopped MariaDB'
    }
  }
  'status' {
    Write-Host ("MariaDB  (127.0.0.1:3306): {0}" -f $(if (Test-DbPort) { 'RUNNING' } else { 'stopped' }))
    Write-Host ("Next.js  (127.0.0.1:3000): {0}" -f $(if (Test-AppPort) { 'RUNNING' } else { 'stopped' }))
    Write-Host 'App URL: http://localhost:3000'
  }
}
