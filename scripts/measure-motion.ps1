param(
    [Parameter(Mandatory)][string]$Serial,
    [Parameter(Mandatory)][string[]]$Step,
    [string]$Package = 'cn.edu.haust.campusassistant.debug',
    [string]$Adb = 'adb',
    [int]$Port = 5037,
    [ValidateRange(30, 240)][double]$RefreshHz = 60,
    [string]$RawOutput
)

$ErrorActionPreference = 'Stop'
function Invoke-MotionAdb {
    & $Adb -P $Port -s $Serial @args
    if ($LASTEXITCODE -ne 0) { throw "ADB command failed with exit code $LASTEXITCODE." }
}

$handset = (Invoke-MotionAdb shell getprop ro.product.model).Trim()
$api = (Invoke-MotionAdb shell getprop ro.build.version.sdk).Trim()
if ((Invoke-MotionAdb shell pm path $Package) -notmatch '^package:') {
    throw "Package $Package is unavailable on $Serial."
}
$viewport = (Invoke-MotionAdb shell wm size | Select-Object -Last 1).Trim()
$null = Invoke-MotionAdb shell dumpsys gfxinfo $Package reset
foreach ($action in $Step) {
    # Keep each command as a single shell argument. The caller supplies device-specific input coordinates.
    $null = Invoke-MotionAdb shell $action
}
Start-Sleep -Milliseconds 550
$dump = Invoke-MotionAdb shell dumpsys gfxinfo $Package framestats
if ($RawOutput) { $dump | Set-Content -LiteralPath $RawOutput -Encoding utf8 }
$columns = $null
$samples = [System.Collections.Generic.List[double]]::new()
$missed = 0
$deadlineSamples = 0
foreach ($line in $dump) {
    if ($line -eq '---PROFILEDATA---') { $columns = $null; continue }
    if ($line.StartsWith('Flags,') -and $line.Contains(',IntendedVsync,')) {
        $columns = $line.Split(',')
        continue
    }
    if ($null -eq $columns -or $line -notmatch '^0,') { continue }
    $fields = $line.Split(',')
    if ($fields.Length -lt $columns.Length -or 'FrameCompleted' -notin $columns) { continue }
    $start = [long]$fields[[array]::IndexOf($columns, 'IntendedVsync')]
    $end = [long]$fields[[array]::IndexOf($columns, 'FrameCompleted')]
    if ($start -le 0 -or $end -le $start -or $end -eq [long]::MaxValue) { continue }
    $samples.Add(($end - $start) / 1e6)
    if ('FrameDeadline' -in $columns) {
        $deadline = [long]$fields[[array]::IndexOf($columns, 'FrameDeadline')]
        if ($deadline -gt $start -and $deadline -lt [long]::MaxValue) {
            $deadlineSamples++
            if ($end -gt $deadline) { $missed++ }
        }
    }
}
if ($samples.Count -eq 0) { throw 'No completed frames captured. Verify the app is foreground during the steps.' }
$samples.Sort()
$budget = 1000 / $RefreshHz
function Get-MotionPercentile([double]$Fraction) {
    $i = [Math]::Max(0, [int][Math]::Ceiling($samples.Count * $Fraction) - 1)
    [Math]::Round($samples[$i], 2)
}
[ordered]@{
    device = $handset
    api = $api
    viewport = $viewport
    package = $Package
    refreshHz = $RefreshHz
    budgetMs = [Math]::Round($budget, 2)
    frames = $samples.Count
    p50Ms = Get-MotionPercentile 0.50
    p95Ms = Get-MotionPercentile 0.95
    p99Ms = Get-MotionPercentile 0.99
    aboveRefreshBudget = @($samples | Where-Object { $_ -gt $budget }).Count
    framesWithDeadline = $deadlineSamples
    missedDeadline = $missed
} | ConvertTo-Json
