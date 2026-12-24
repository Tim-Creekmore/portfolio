<#
.SYNOPSIS
  Registers the nightly site-sync job (tools/site-sync/site-sync.mjs) with Windows Task Scheduler.

.DESCRIPTION
  Daily at 04:30 local time, as the current user, only while that user is logged on (so no password is
  stored, and git can use the user's saved GitHub sign-in). A missed start (PC off or asleep, user logged
  out) runs as soon as possible afterwards. Only when a network is available. No window: node runs under
  a headless console host.

  The task runs the job script from the job's own checkout. If that checkout doesn't exist yet, this script
  clones it first (the only thing it creates besides the task). Re-running this script replaces the task.

  Remove it with unregister-task.ps1.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\site-sync\register-task.ps1
#>
[CmdletBinding()]
param(
  [string]$TaskName = 'site-sync',
  [string]$Checkout = (Join-Path $env:USERPROFILE 'repos\_jobs\timshouse-sync'),
  [string]$Remote = 'https://github.com/Tim-Creekmore/portfolio.git',
  [string]$At = '04:30'
)
$ErrorActionPreference = 'Stop'

$node = (Get-Command node -ErrorAction Stop).Source
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
if (-not (Test-Path $conhost)) { throw "conhost.exe not found at $conhost" }

if (-not (Test-Path (Join-Path $Checkout '.git'))) {
  Write-Host "Cloning the job's checkout into $Checkout"
  New-Item -ItemType Directory -Force (Split-Path $Checkout) | Out-Null
  git clone --quiet -c core.autocrlf=false --branch main $Remote $Checkout
  if ($LASTEXITCODE -ne 0) { throw 'git clone failed' }
}
$script = Join-Path $Checkout 'tools\site-sync\site-sync.mjs'
if (-not (Test-Path $script)) { throw "$script is missing: is the site-sync branch merged into main yet?" }

# conhost --headless: the console app gets no window at all (a plain node task would flash one at 04:30).
$action = New-ScheduledTaskAction -Execute $conhost `
  -Argument "--headless `"$node`" `"$script`" --checkout `"$Checkout`"" `
  -WorkingDirectory $Checkout
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -RunOnlyIfNetworkAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
  -MultipleInstances IgnoreNew
# Interactive: runs as you, only while you're logged on; Windows stores no password for it.
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'Nightly: refresh /receipts and the commit counts on timothycreekmore.com; publish only if every check passes. Log: %LOCALAPPDATA%\site-sync\logs' `
  -Force | Out-Null

Write-Host "Registered '$TaskName': daily at $At, from $Checkout."
Write-Host "Run it now:   Start-ScheduledTask -TaskName $TaskName"
Write-Host "Logs:         $(Join-Path $env:LOCALAPPDATA 'site-sync\logs')"
