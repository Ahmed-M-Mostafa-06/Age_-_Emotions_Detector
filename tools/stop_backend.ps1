# Stops ONLY this project's backend (uvicorn app.main:app). It runs on port 8010; port 8000 is also checked
# because older versions used it. Anything else (e.g. Smart Eye's backend "app:app") is left alone.
param([switch]$OldPortOnly)
$found = $false
$ports = if ($OldPortOnly) { @(8000) } else { @(8010, 8000) }
foreach ($port in $ports) {
    $conns = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
    foreach ($c in $conns) {
        $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction SilentlyContinue
        if ($p -and $p.CommandLine -like '*app.main:app*') {
            Stop-Process -Id $p.ProcessId -Force
            Write-Host " [OK] Backend stopped (port $port)."
            $found = $true
        }
    }
}
if (-not $found) { Write-Host ' [i] The backend is not running.' }
