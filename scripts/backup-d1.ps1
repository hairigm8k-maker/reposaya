# ============================================================================
# HairiHosting - D1 database backup
# ----------------------------------------------------------------------------
# Exports the live sitehost-db to a .sql file OUTSIDE this repo (the file holds
# user data: emails, password hashes, sessions; never commit it).
#
#   powershell -ExecutionPolicy Bypass -File scripts\backup-d1.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\backup-d1.ps1 -Keep 8 -Dir D:\Backups
#
# Needs: Node.js and a Cloudflare login (npx wrangler login, once).
# Run it at a quiet hour: D1 may answer slower while an export is running.
#
# Restoring:
#   - Recent mistake (last 7 days free / 30 days paid): D1 Time Travel, no file needed
#       npx wrangler d1 time-travel info sitehost-db
#       npx wrangler d1 time-travel restore sitehost-db --timestamp=2026-12-15T10:00:00Z
#   - Older or full rebuild: import one of these files into a NEW database first,
#     check it, then point wrangler.toml / Pages at it.
#       npx wrangler d1 create sitehost-db-restore
#       npx wrangler d1 execute sitehost-db-restore --remote --file=<backup.sql>
# ============================================================================
param(
  [string]$Dir = (Join-Path $HOME "HairiHosting-backups"),
  [int]$Keep = 12
)
$ErrorActionPreference = "Stop"

New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$stamp = Get-Date -Format "yyyy-MM-dd_HHmm"
$file = Join-Path $Dir ("sitehost-db_" + $stamp + ".sql")

Write-Host "Exporting sitehost-db -> $file"
$workerDir = Join-Path $PSScriptRoot "..\workers\sitehost-router"
Push-Location $workerDir
try {
  $env:WRANGLER_HIDE_BANNER = "true"
  npx -y wrangler@4 d1 export sitehost-db --remote --output="$file"
  if ($LASTEXITCODE -ne 0) { throw "wrangler export failed (exit $LASTEXITCODE)" }
} finally {
  Pop-Location
}

$size = (Get-Item $file).Length
if ($size -lt 1024) { throw "Backup looks empty ($size bytes): $file" }
Write-Host ("Done: {0:N1} MB" -f ($size / 1MB))

# keep only the newest $Keep backups
Get-ChildItem -Path $Dir -Filter "sitehost-db_*.sql" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip $Keep |
  ForEach-Object { Write-Host "Removing old backup $($_.Name)"; Remove-Item $_.FullName }
