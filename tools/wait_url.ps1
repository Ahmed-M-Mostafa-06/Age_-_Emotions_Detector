# Waits until a URL answers. -Health: also needs the backend's /health to say "status": "ok".
# exit 0 = ready, 1 = timed out.
param([string]$Url, [int]$Seconds = 600, [switch]$Health)
$deadline = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $deadline) {
    try {
        $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 4
        if (-not $Health) { exit 0 }
        $j = ConvertFrom-Json $r.Content
        # must be THIS project's backend (Smart Eye's backend also answers /health)
        if ($j.status -eq 'ok' -and $j.age_model) { exit 0 }
    } catch { }
    Start-Sleep -Seconds 2
}
exit 1
