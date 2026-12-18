# Checks a Store package with the Windows App Certification Kit. Run it as administrator: WACK
# installs the package, runs its tests, and removes it. The report goes beside the package.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$PackagePath)
$ErrorActionPreference = 'Stop'
$package = [IO.Path]::GetFullPath($PackagePath)
$appcert = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10/App Certification Kit/appcert.exe'
if (!(Test-Path $appcert)) { throw 'Install the Windows SDK with the App Certification Kit.' }
$report = Join-Path (Split-Path $package) 'wack-report.xml'
if (Test-Path $report) { Remove-Item -LiteralPath $report }
& $appcert reset
& $appcert test -appxpackagepath $package -reportoutputpath $report
if (!(Test-Path $report)) { throw "WACK wrote no report (exit $LASTEXITCODE)." }
[xml]$result = Get-Content $report -Raw
"Overall: $($result.REPORT.OVERALL_RESULT)"
# Every test that did not pass, with its messages.
foreach ($test in $result.SelectNodes('//TEST')) {
    if ($test.RESULT.'#cdata-section' -ne 'PASS') {
        "$($test.RESULT.'#cdata-section'): $($test.NAME)$(if ($test.OPTIONAL -eq 'TRUE') { ' (optional)' })"
        foreach ($message in $test.SelectNodes('.//MESSAGE')) { "  $($message.TEXT)" }
    }
}
"Report: $report"
