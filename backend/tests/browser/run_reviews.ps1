$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
Push-Location -LiteralPath $projectRoot
try {
    $health = Invoke-RestMethod 'http://127.0.0.1:8080/v1/health' -TimeoutSec 3
    if ($health.mode -notmatch 'off') { throw 'Start localhost with Open Food Facts enabled; the real Vinamilk reading cases need it.' }
    $artifactRoot = Join-Path $projectRoot '.playwright-cli'
    New-Item -ItemType Directory -Path $artifactRoot -Force | Out-Null
    $report = @()
    foreach ($review in (Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*_review.js' | Sort-Object Name)) {
        $started = Get-Date
        & npx.cmd --yes '@playwright/cli@0.1.24' -s=review-runner open 'http://127.0.0.1:8080/' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not open browser for $($review.Name)" }
        try {
            $output = & npx.cmd --yes '@playwright/cli@0.1.24' -s=review-runner run-code "--filename=$($review.FullName)" 2>&1
            $passed = $LASTEXITCODE -eq 0 -and ($output -join "`n") -match '### Result'
            $logPath = Join-Path $artifactRoot ($review.BaseName + '.log')
            $output | Out-File -LiteralPath $logPath -Encoding utf8
            $report += [pscustomobject]@{ test=$review.Name; passed=$passed; seconds=[math]::Round(((Get-Date)-$started).TotalSeconds,1) }
            $report | ConvertTo-Json | Out-File -LiteralPath (Join-Path $artifactRoot 'review-report.json') -Encoding utf8
            Write-Output "$($review.Name): $passed"
            if (-not $passed) { throw "Browser review failed; inspect $logPath" }
        } finally {
            & npx.cmd --yes '@playwright/cli@0.1.24' -s=review-runner close | Out-Null
        }
    }
    Write-Output "Passed $($report.Count) browser reviews. Artifacts: $artifactRoot"
} finally { Pop-Location }
