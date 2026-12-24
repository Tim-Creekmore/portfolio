<#
.SYNOPSIS
  Removes the nightly site-sync task. Leaves the job's checkout and its logs in place (delete those by hand
  if you want them gone: ~\repos\_jobs\timshouse-sync and %LOCALAPPDATA%\site-sync).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\site-sync\unregister-task.ps1
#>
[CmdletBinding()]
param([string]$TaskName = 'site-sync')
$ErrorActionPreference = 'Stop'

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if (-not $task) { Write-Host "No task named '$TaskName'; nothing to do."; return }
Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
Write-Host "Removed '$TaskName'."
