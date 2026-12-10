param(
  [switch]$Link
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$PluginsRoot = Join-Path $HOME ".gemini\config\plugins"
$OldTargetDir = Join-Path $PluginsRoot "agy-experiment-board"
$TargetDir = Join-Path $PluginsRoot "research-table"

New-Item -ItemType Directory -Force -Path $PluginsRoot | Out-Null

# Clean up legacy plugin directory if present
if (Test-Path $OldTargetDir) {
  Write-Host "Cleaning up legacy agy-experiment-board plugin..." -ForegroundColor Yellow
  $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*agy-experiment-board*mcp-server.cjs*' }
  foreach ($p in $procs) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 200
  $oldItem = Get-Item $OldTargetDir -Force
  if ($oldItem.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    $oldItem.Delete()
  } else {
    Remove-Item -Recurse -Force $OldTargetDir
  }
}

if (Test-Path $TargetDir) {
  $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*research-table*mcp-server.cjs*' }
  foreach ($p in $procs) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 200
  $item = Get-Item $TargetDir -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    $item.Delete()
  } else {
    Remove-Item -Recurse -Force $TargetDir
  }
}

if ($Link) {
  Write-Host "Linking $TargetDir -> $RepoRoot (Directory Junction) ..." -ForegroundColor Cyan
  New-Item -ItemType Junction -Path $TargetDir -Target $RepoRoot | Out-Null
} else {
  Write-Host "Installing Research-Table plugin bundle to $TargetDir ..." -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
  foreach ($entry in @("plugin.json", "mcp_config.json", "README.md", "README_EN.md", "CHANGELOG.md", "LICENSE", "assets", "dist", "skills", "examples")) {
    $src = Join-Path $RepoRoot $entry
    if (Test-Path $src) {
      Copy-Item -Recurse -Force $src (Join-Path $TargetDir $entry)
    }
  }
}

Write-Host "Installed Research-Table successfully!" -ForegroundColor Green
Write-Host "Open Antigravity -> Side Pane (+) -> 'Research-Table' or ask the AI to open Research-Table."
