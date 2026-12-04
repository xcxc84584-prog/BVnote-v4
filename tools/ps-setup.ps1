# Cluster Note local pairing installer. Review before execution.
# The download generator supplies versioned config, localized text and embedded runtime.
$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $cfg = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__CONFIG_B64__')) | ConvertFrom-Json
  $C = $cfg.config; $T = $cfg.text
  if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSVersion.Major -lt 5) { throw 'Windows PowerShell 5+ required' }
  $root = Join-Path $env:LOCALAPPDATA $C.installDir
  if (Test-Path -LiteralPath $root) { Write-Host $T.existing; return }
  Write-Host $T.checkPorts
  $ip = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
  @($ip.GetActiveTcpListeners() | ForEach-Object { [pscustomobject]@{Protocol='TCP'; Address=$_.Address; Port=$_.Port} }) + @($ip.GetActiveUdpListeners() | ForEach-Object { [pscustomobject]@{Protocol='UDP'; Address=$_.Address; Port=$_.Port} }) | Sort-Object Port,Protocol | Format-Table -AutoSize | Out-Host
  function Test-FreePort([int]$port) {
    if (@($ip.GetActiveTcpListeners() | Where-Object Port -eq $port).Count -or @($ip.GetActiveUdpListeners() | Where-Object Port -eq $port).Count) { return $false }
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
    try { $listener.Server.ExclusiveAddressUse=$true; $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
  }
  $port = 0
  do { $raw = Read-Host $T.choosePort; $valid = [int]::TryParse($raw,[ref]$port) -and $port -ge $C.minPort -and $port -le $C.maxPort; if ($valid) { $valid=Test-FreePort $port }; if (-not $valid) { Write-Host $T.portUnavailable } } until ($valid)
  Write-Host ($T.installPlan + ' ' + $root + ' | Node.js ' + $C.nodeVersion)
  if ((Read-Host ($T.consent + ' [Y/N]')) -notmatch '^[Yy]$') { Write-Host $T.cancelled; return }
  $arch = $env:PROCESSOR_ARCHITEW6432; if (-not $arch) { $arch=$env:PROCESSOR_ARCHITECTURE }
  $arch = switch ($arch.ToUpperInvariant()) { 'AMD64' {'x64'} 'ARM64' {'arm64'} 'X86' {'x86'} default {throw 'unsupported_architecture'} }
  $parent = Split-Path -Parent $root; [IO.Directory]::CreateDirectory($parent) | Out-Null
  if ((Get-Item -LiteralPath $parent).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'unsafe_install_path' }
  $stage = Join-Path $parent ('.setup-' + [Guid]::NewGuid().ToString('N'))
  [IO.Directory]::CreateDirectory($stage) | Out-Null
  try {
    $node = Join-Path $stage 'node.exe'
    $expected = $C.nodeHashes.PSObject.Properties[$arch].Value
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference='SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri ($C.nodeOrigin + '/v' + $C.nodeVersion + '/win-' + $arch + '/node.exe') -OutFile $node -MaximumRedirection 0
    if ((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'runtime_integrity_failed' }
    if ((& $node --version) -ne ('v' + $C.nodeVersion)) { throw 'runtime_version_failed' }
    $runtime = [Convert]::FromBase64String('__RUNTIME_B64__')
    $sha = [Security.Cryptography.SHA256]::Create(); try { $hash = ([BitConverter]::ToString($sha.ComputeHash($runtime))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
    if ($hash -ne '__RUNTIME_SHA__') { throw 'agent_integrity_failed' }
    [IO.File]::WriteAllBytes((Join-Path $stage 'agent.mjs'),$runtime)
    $C | Add-Member -NotePropertyName port -NotePropertyValue $port
    $cfg | Add-Member -NotePropertyName deviceId -NotePropertyValue ([Guid]::NewGuid().ToString())
    $utf8 = New-Object Text.UTF8Encoding($false)
    [IO.File]::WriteAllText((Join-Path $stage 'config.json'),($cfg | ConvertTo-Json -Depth 12 -Compress),$utf8)
    $start = @'
@echo off
chcp 65001 >nul
cd /d "%~dp0"
"%~dp0node.exe" "%~dp0agent.mjs"
pause
'@
    $stop = @'
@echo off
cd /d "%~dp0"
if exist "%~dp0running.lock" (type nul > "%~dp0stop.request")
'@
    $uninstall = @'
@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0running.lock" (
 echo __STOP_FIRST__
 pause
 exit /b 1
)
choice /C YN /M "__REMOVE_CONFIRM__"
if not errorlevel 1 exit /b 1
if errorlevel 2 exit /b 0
del /q "%~dp0node.exe" "%~dp0agent.mjs" "%~dp0config.json" "%~dp0Cluster-Agent-Start.cmd" "%~dp0Cluster-Agent-Stop.cmd" "%~dp0stop.request" 2>nul
cd /d "%TEMP%"
del /q "%~f0" & rmdir "%~dp0" 2>nul
'@
    $uninstall=$uninstall.Replace('__STOP_FIRST__',[string]$T.stopFirst).Replace('__REMOVE_CONFIRM__',[string]$T.removeConfirm)
    foreach ($item in @(@{name='Cluster-Agent-Start.cmd';body=$start},@{name='Cluster-Agent-Stop.cmd';body=$stop},@{name='Cluster-Agent-Uninstall.cmd';body=$uninstall})) { [IO.File]::WriteAllText((Join-Path $stage $item.name),($item.body -replace '(?<!\r)\n',"`r`n"),$utf8) }
    if (-not (Test-FreePort $port)) { throw 'port_in_use' }
    if (Test-Path -LiteralPath $root) { throw 'install_exists' }
    [IO.Directory]::Move($stage,$root)
    Write-Host $T.installed
    & (Join-Path $root 'node.exe') (Join-Path $root 'agent.mjs')
  } finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
  }
} catch { if ($T) { Write-Host $T.setupFailed } else { Write-Host 'Local Agent setup failed.' }; Write-Host $_.Exception.Message; exit 1 }
