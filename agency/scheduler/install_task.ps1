# The agency's scheduled check: a Windows scheduled task that runs the headless runner every 30 minutes.
# The user approved it on 2026-11-21 ("do the scheduler, make the checks every 30 mins instead and only if its not active already").
#
#   powershell -File agency/scheduler/install_task.ps1            create or update the task
#   powershell -File agency/scheduler/install_task.ps1 -Remove    delete it
#   powershell -File agency/scheduler/install_task.ps1 -Status    show it and its last result
#
# What each check does (agency/core/runner_claude.py --scheduled):
#   - if a runner is already active (it holds the OS file lock), it logs one line and exits;
#   - re-queues paused tasks whose reset time has passed;
#   - if nothing is queued, it logs one line and exits, so it spends no Claude usage;
#   - otherwise it checks the usage gate and drains the queue.
# Windows also refuses to start a second copy while one is running (MultipleInstances IgnoreNew).
# It runs as you, only while you are logged on, with no window (pythonw). Every check logs to agency/workspace/runner.log.
param([switch]$Remove, [switch]$Status)

$Name = "agency-runner"
$Repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$Runner = Join-Path $Repo "agency\core\runner_claude.py"

if ($Remove) {
    Unregister-ScheduledTask -TaskName $Name -Confirm:$false -ErrorAction SilentlyContinue
    "removed $Name"
    return
}
if ($Status) {
    $t = Get-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue
    if (-not $t) { "$Name is not installed"; return }
    $i = Get-ScheduledTaskInfo -TaskName $Name
    "$Name  state: $($t.State)  last run: $($i.LastRunTime)  last result: $($i.LastTaskResult)  next run: $($i.NextRunTime)"
    "action: $($t.Actions[0].Execute) $($t.Actions[0].Arguments)  (in $($t.Actions[0].WorkingDirectory))"
    return
}

$python = (Get-Command python -ErrorAction Stop).Source
$pythonw = Join-Path (Split-Path $python) "pythonw.exe"
if (-not (Test-Path $pythonw)) { $pythonw = $python }

$action = New-ScheduledTaskAction -Execute $pythonw -Argument ('"{0}" --scheduled' -f $Runner) -WorkingDirectory $Repo
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 30)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2) -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $Name -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
    -Description "agency: every 30 min, run queued headless agent tasks (skips if a runner is active). Remove: agency/scheduler/install_task.ps1 -Remove" -Force | Out-Null
"installed ${Name}: $pythonw `"$Runner`" --scheduled, every 30 minutes"
