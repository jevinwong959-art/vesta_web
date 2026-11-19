param(
    [Parameter(Mandatory = $true)][string]$Email,
    [string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
    $OutputDirectory = Join-Path $scriptDirectory '..\.local\deploy-560'
}
if ($Email -notmatch '^[0-9]+@qq\.com$') { throw 'Use the selected QQ mailbox address.' }
$privateDirectory = [IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $privateDirectory -Force | Out-Null
$localIdentity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $privateDirectory /inheritance:r /grant:r "${localIdentity}:(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not protect private configuration directory.' }
$runtimeFile = Join-Path $privateDirectory 'runtime.env'
$adminFile = Join-Path $privateDirectory 'admin.json'
if ((Test-Path -LiteralPath $runtimeFile) -or (Test-Path -LiteralPath $adminFile)) {
    throw 'Configuration already exists. Do not overwrite deployment credentials.'
}
Write-Host 'Vesta deployment: credentials stay in a private local directory.'
Write-Host 'Enable SMTP in QQ Mail settings first. Enter the authorization code, not your QQ password.'
$smtpSecret = Read-Host 'QQ SMTP authorization code (hidden)' -AsSecureString
$smtpCode = [Net.NetworkCredential]::new('', $smtpSecret).Password.Trim()
if ($smtpCode.Length -lt 8 -or $smtpCode -match '\s') { throw 'Invalid SMTP authorization code.' }
$username = Read-Host 'Website admin username (Enter for vesta_admin)'
if (-not $username) { $username = 'vesta_admin' }
if ($username -notmatch '^[a-z][a-z0-9_-]{2,39}$') { throw 'Invalid admin username.' }
$adminSecret = Read-Host 'New website admin password (12+ characters, hidden)' -AsSecureString
$password = [Net.NetworkCredential]::new('', $adminSecret).Password
$confirmationSecret = Read-Host 'Repeat website admin password (hidden)' -AsSecureString
$confirmation = [Net.NetworkCredential]::new('', $confirmationSecret).Password
if ($password.Length -lt 12 -or $password -ne $confirmation -or $password -match '[\r\n]') {
    throw 'Passwords must match and contain at least 12 characters.'
}
$randomBytes = New-Object byte[] 32
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
$random.GetBytes($randomBytes)
$random.Dispose()
$databasePassword = [Convert]::ToBase64String($randomBytes).TrimEnd('=').Replace('+','-').Replace('/','_')
$encodedEmail = [Uri]::EscapeDataString($Email)
$encodedCode = [Uri]::EscapeDataString($smtpCode)
$runtimeLines = @(
    'NODE_ENV=production', 'VESTA_MODE=operations', 'PORT=3100',
    'SITE_ORIGIN=https://www.vestaww.shop', 'TRUST_LOOPBACK_PROXY=true',
    'EXTERNAL_DATABASE=true',
    "DATABASE_URL=postgresql://vesta:${databasePassword}@127.0.0.1:5432/vesta_operations",
    'UPLOAD_DIR=/var/lib/vesta/uploads', 'BACKUP_DIR=/var/lib/vesta/backups',
    'CHROMIUM_PATH=/usr/bin/google-chrome-stable', 'FX_AUTO=true',
    "SMTP_URL=smtps://${encodedEmail}:${encodedCode}@smtp.qq.com:465", "MAIL_FROM=$Email"
)
# Admin input is JSON: dotenv/shell quoting must never reinterpret password chars.
$adminJson = @{ username=$username; password=$password; email=$Email } | ConvertTo-Json -Compress
$utf8 = New-Object Text.UTF8Encoding $false
function Write-PrivateNew([string]$Path, [string]$Content) {
    $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
        $bytes = $utf8.GetBytes($Content)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
}
Write-PrivateNew $runtimeFile (($runtimeLines -join "`n") + "`n")
Write-PrivateNew $adminFile $adminJson
Write-Host 'Saved private runtime.env and admin.json. No credentials were sent to the server.'
Write-Host 'Return to Codex and reply: private configuration ready.'
