# Run with Windows PowerShell 5.1; all credentials below are fictional.
$ErrorActionPreference = 'Stop'
$repository = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$testRoot = Join-Path $repository ('.local\config-check-' + [Guid]::NewGuid().ToString('N'))
$scriptsDirectory = Join-Path $testRoot 'scripts'
New-Item -ItemType Directory -Path $scriptsDirectory -Force | Out-Null
$scriptFile = Join-Path $scriptsDirectory 'configure-deployment.ps1'
Copy-Item -LiteralPath (Join-Path $repository 'scripts\configure-deployment.ps1') -Destination $scriptFile
$global:vestaConfigTestAnswers = New-Object 'System.Collections.Generic.Queue[string]'
$global:vestaConfigTestAnswers.Enqueue('FictionalSmtpCode')
$global:vestaConfigTestAnswers.Enqueue('')
$fakePassword = 'Test-only-quote"-dollar$-tick`-2026'
$global:vestaConfigTestAnswers.Enqueue($fakePassword)
$global:vestaConfigTestAnswers.Enqueue($fakePassword)
function Read-Host {
    param([string]$Prompt, [switch]$AsSecureString)
    if ($global:vestaConfigTestAnswers.Count -eq 0) { throw 'Unexpected credential prompt' }
    $value = $global:vestaConfigTestAnswers.Dequeue()
    if ($AsSecureString) { return ConvertTo-SecureString $value -AsPlainText -Force }
    return $value
}
& $scriptFile -Email '123456789@qq.com'
$output = Join-Path $testRoot '.local\deploy-560'
$runtime = Join-Path $output 'runtime.env'
$adminPath = Join-Path $output 'admin.json'
if (!(Test-Path -LiteralPath $runtime) -or !(Test-Path -LiteralPath $adminPath)) {
    throw 'Default output path was not resolved relative to the script'
}
$admin = Get-Content -LiteralPath $adminPath -Raw | ConvertFrom-Json
if ($admin.username -ne 'vesta_admin' -or $admin.email -ne '123456789@qq.com' -or $admin.password -cne $fakePassword) {
    throw 'Credential serialization/default username failed'
}
$config = Get-Content -LiteralPath $runtime -Raw
if ($config -notmatch 'SMTP_URL=smtps://123456789%40qq.com:FictionalSmtpCode@smtp.qq.com:465' -or $config -match 'Test-only') {
    throw 'Runtime mail configuration or admin credential separation failed'
}
if (!(Get-Acl -LiteralPath $output).AreAccessRulesProtected) { throw 'Private directory inherits permissions' }
$original = (Get-FileHash -LiteralPath $runtime).Hash
$refused = $false
try { & $scriptFile -Email '123456789@qq.com' }
catch { $refused = $_.Exception.Message -like 'Configuration already exists*' }
if (!$refused -or (Get-FileHash -LiteralPath $runtime).Hash -ne $original) { throw 'Existing configuration was not protected' }
Write-Host ('PASS: PowerShell ' + $PSVersionTable.PSVersion + '; default path, private outputs, quoting, and overwrite refusal.')

