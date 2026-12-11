$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (-not (Get-Command wrangler -ErrorAction SilentlyContinue)) { throw 'Install a reviewed Wrangler version and authenticate first.' }
wrangler --version
if ($LASTEXITCODE -ne 0) { throw 'Wrangler unavailable' }
wrangler whoami
if ($LASTEXITCODE -ne 0) { throw 'Authenticate Wrangler first' }
Write-Host 'This script creates development resources only. Review account and billing first.'
if ((Read-Host 'Type CREATE-PLAYGO-DEV to proceed') -ne 'CREATE-PLAYGO-DEV') { exit 1 }
foreach ($bucket in @('playgo-masters-dev','playgo-streams-dev','playgo-artwork-dev','playgo-ads-dev','playgo-private-dev')) {
  wrangler r2 bucket create $bucket
  if ($LASTEXITCODE -ne 0) { throw "Bucket creation failed: $bucket. Inspect existing resources before retry." }
}
wrangler d1 create playgo-recognition-dev
if ($LASTEXITCODE -ne 0) { throw 'D1 creation failed' }
Write-Host 'Copy wrangler.toml.example to wrangler.toml, set actual D1 ID, configure secrets, then apply local migrations and test before deployment.'
