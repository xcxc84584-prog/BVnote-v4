# Cluster Note local pairing installer. Review before execution.
# The download generator supplies versioned config, localized text and embedded runtime.
$ErrorActionPreference = 'Stop'
$setupLock = $null
# Windows PowerShell 5.1 assumes the system ANSI code page for BOM-less Get-Content.
# The existing Node-compatible configuration is deliberately UTF-8 without BOM.
function Read-LocalAgentConfig([string]$path) {
  try {
    $bytes = [IO.File]::ReadAllBytes($path)
    $offset = 0
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191) { $offset=3 }
    $utf8 = [Text.UTF8Encoding]::new($false,$true)
    $json = $utf8.GetString($bytes,$offset,$bytes.Length-$offset)
    $value = ConvertFrom-Json -InputObject $json -ErrorAction Stop
    if ($null -eq $value -or $null -eq $value.config -or $null -eq $value.deviceId) { throw 'invalid_config_shape' }
    return $value
  } catch {
    # Do not echo the raw JSON or try guessing a damaged configuration.
    throw 'existing_config_invalid'
  }
}
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $cfg = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__CONFIG_B64__')) | ConvertFrom-Json
  $C = $cfg.config; $T = $cfg.text
  if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSVersion.Major -lt 5) { throw 'Windows PowerShell 5+ required' }
  $root = Join-Path $env:LOCALAPPDATA $C.installDir
  $parent = Split-Path -Parent $root
  [IO.Directory]::CreateDirectory($parent) | Out-Null
  if ((Get-Item -LiteralPath $parent).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'unsafe_install_path' }
  $lockPath = Join-Path $parent 'local-agent-setup.lock'
  if ((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe_install_path' }
  $setupLock = [IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
  $existing = Test-Path -LiteralPath $root
  $knownFiles = @('node.exe','agent.mjs','config.json','Cluster-Agent-Start.cmd','Cluster-Agent-Stop.cmd','Cluster-Agent-Uninstall.cmd')
  $deviceId = [Guid]::NewGuid().ToString()
  $preferredPort = $C.recommendedPort
  function Assert-RegularPath([string]$path) {
    if (Test-Path -LiteralPath $path) {
      $item = Get-Item -LiteralPath $path -Force
      if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe_install_path' }
    }
  }
  function Get-InstalledAgentProcess {
    $nodePath = Join-Path $root 'node.exe'
    $agentPath = Join-Path $root 'agent.mjs'
    $pattern = '(?i)(?:^|\s)"?' + [Regex]::Escape($agentPath) + '"?(?:\s|$)'
    @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop | Where-Object { $_.ExecutablePath -eq $nodePath -and $_.CommandLine -match $pattern })
  }
  function Stop-InstalledAgent {
    $running = Join-Path $root 'running.lock'
    $stopFile = Join-Path $root 'stop.request'
    Assert-RegularPath $running
    Assert-RegularPath $stopFile
    $agents = @(Get-InstalledAgentProcess)
    $supervisors = @($agents | Where-Object { $_.CommandLine -match '(?:^|\s)--supervise(?:\s|$)' })
    $children = @($agents | Where-Object { $_.CommandLine -notmatch '(?:^|\s)--supervise(?:\s|$)' })
    if ($supervisors.Count -gt 1 -or $children.Count -gt 1) { throw 'multiple_agent_processes' }
    if ($agents.Count -gt 0) {
      $lockedPid = 0
      if ($children.Count -eq 1 -and (-not (Test-Path -LiteralPath $running) -or -not [int]::TryParse(([IO.File]::ReadAllText($running)).Trim(),[ref]$lockedPid) -or $lockedPid -ne $children[0].ProcessId)) { throw 'agent_identity_mismatch' }
      Write-Host $T.stoppingPrevious
      [IO.File]::WriteAllText($stopFile,'')
      $watch = [Diagnostics.Stopwatch]::StartNew()
      do {
        Start-Sleep -Milliseconds $C.stopPollMs
        $agents = @(Get-InstalledAgentProcess)
      } while ($agents.Count -gt 0 -and $watch.ElapsedMilliseconds -lt $C.stopTimeoutMs)
      if ($agents.Count -gt 0) { throw 'agent_stop_timeout' }
    }
    # A stale lock is removed only after the exact installed agent is absent.
    # Never kill by PID, name or port; PID reuse is harmless. If the original
    # PID still exists but cannot be inspected, fail closed rather than guess.
    if (@(Get-InstalledAgentProcess).Count -gt 0) { throw 'agent_still_running' }
    if (Test-Path -LiteralPath $running) {
      $stalePid = 0
      if ([int]::TryParse(([IO.File]::ReadAllText($running)).Trim(),[ref]$stalePid) -and $stalePid -gt 0) {
        $candidate = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $stalePid) -ErrorAction Stop
        if ($candidate -and $candidate.Name -eq 'node.exe' -and (-not $candidate.ExecutablePath -or -not $candidate.CommandLine)) { throw 'agent_identity_unverifiable' }
        # A reused PID belonging to a different executable cannot be our Node agent.
        if ($candidate -and -not $candidate.Name -and -not $candidate.ExecutablePath) { throw 'agent_identity_unverifiable' }
        if ($candidate -and $candidate.ExecutablePath -eq (Join-Path $root 'node.exe')) { throw 'agent_identity_mismatch' }
      }
    }
    foreach ($path in @($running,$stopFile)) { Assert-RegularPath $path; if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
    Write-Host $T.previousStopped
  }
  if ($existing) {
    $rootItem = Get-Item -LiteralPath $root -Force
    if (-not $rootItem.PSIsContainer -or ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe_install_path' }
    foreach ($name in $knownFiles) { Assert-RegularPath (Join-Path $root $name) }
    $oldConfigPath = Join-Path $root 'config.json'
    if (-not (Test-Path -LiteralPath $oldConfigPath) -or -not (Test-Path -LiteralPath (Join-Path $root 'agent.mjs')) -or -not (Test-Path -LiteralPath (Join-Path $root 'node.exe'))) { throw 'unrecognized_installation' }
    try { $oldConfig = Read-LocalAgentConfig $oldConfigPath } catch { Write-Host $T.configInvalid; throw }
    if ($oldConfig.config.host -ne $C.host -or $oldConfig.config.origin -ne $C.origin -or $oldConfig.config.installDir -ne $C.installDir -or $oldConfig.config.protocol -ne $C.protocol) { throw 'unrecognized_installation' }
    $previousId = [Guid]::Empty
    if ([Guid]::TryParse([string]$oldConfig.deviceId,[ref]$previousId)) { $deviceId=$previousId.ToString() }
    Assert-RegularPath (Join-Path $root $C.pairTokenFile)
    if ($oldConfig.config.port -ge $C.minPort -and $oldConfig.config.port -le $C.maxPort -and $C.blockedPorts -notcontains $oldConfig.config.port) { $preferredPort=$oldConfig.config.port }
    Write-Host $T.reconfigureFound
    if ((Read-Host ($T.reconfigureConsent + ' [Y/N]')) -notmatch '^[Yy]$') { Write-Host $T.cancelled; return }
    try { Stop-InstalledAgent } catch { Write-Host $T.stopFailed; throw }
  }
  Write-Host $T.checkPorts
  $ip = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
  @($ip.GetActiveTcpListeners() | ForEach-Object { [pscustomobject]@{Protocol='TCP'; Address=$_.Address; Port=$_.Port} }) + @($ip.GetActiveUdpListeners() | ForEach-Object { [pscustomobject]@{Protocol='UDP'; Address=$_.Address; Port=$_.Port} }) | Sort-Object Port,Protocol | Format-Table -AutoSize | Out-Host
  function Test-FreePort([int]$port) {
    if (@($ip.GetActiveTcpListeners() | Where-Object Port -eq $port).Count -or @($ip.GetActiveUdpListeners() | Where-Object Port -eq $port).Count) { return $false }
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
    try { $listener.Server.ExclusiveAddressUse=$true; $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
  }
  $port = 0
  do {
    $raw = Read-Host ($T.choosePort + ' (' + $T.portRecommendation + ': ' + $preferredPort + ')')
    if ([string]::IsNullOrWhiteSpace($raw)) { $raw=[string]$preferredPort }
    $valid = [int]::TryParse($raw,[ref]$port) -and $port -ge $C.minPort -and $port -le $C.maxPort
    if ($valid -and $C.blockedPorts -contains $port) { Write-Host $T.blockedPort; $valid=$false; continue }
    if ($valid) { $valid=Test-FreePort $port }
    if (-not $valid) { Write-Host $T.portUnavailable }
  } until ($valid)
  Write-Host ($T.installPlan + ' ' + $root + ' | Node.js ' + $C.nodeVersion)
  if ((Read-Host ($T.consent + ' [Y/N]')) -notmatch '^[Yy]$') { Write-Host $T.cancelled; return }
  $arch = $env:PROCESSOR_ARCHITEW6432; if (-not $arch) { $arch=$env:PROCESSOR_ARCHITECTURE }
  $arch = switch ($arch.ToUpperInvariant()) { 'AMD64' {'x64'} 'ARM64' {'arm64'} 'X86' {'x86'} default {throw 'unsupported_architecture'} }
  $stage = Join-Path $parent ('.setup-' + [Guid]::NewGuid().ToString('N'))
  [IO.Directory]::CreateDirectory($stage) | Out-Null
  $preserveStage = $false
  try {
    $node = Join-Path $stage 'node.exe'
    $expected = $C.nodeHashes.PSObject.Properties[$arch].Value
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference='SilentlyContinue'
    $oldNode = Join-Path $root 'node.exe'
    if ($existing -and (Get-FileHash -LiteralPath $oldNode -Algorithm SHA256).Hash.ToLowerInvariant() -eq $expected) {
      Write-Host $T.reuseRuntime
      [IO.File]::Copy($oldNode,$node,$false)
    } else {
      Invoke-WebRequest -UseBasicParsing -Uri ($C.nodeOrigin + '/v' + $C.nodeVersion + '/win-' + $arch + '/node.exe') -OutFile $node -MaximumRedirection 0
    }
    if ((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'runtime_integrity_failed' }
    if ((& $node --version) -ne ('v' + $C.nodeVersion)) { throw 'runtime_version_failed' }
    $runtime = [Convert]::FromBase64String('__RUNTIME_B64__')
    $sha = [Security.Cryptography.SHA256]::Create(); try { $hash = ([BitConverter]::ToString($sha.ComputeHash($runtime))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
    if ($hash -ne '__RUNTIME_SHA__') { throw 'agent_integrity_failed' }
    [IO.File]::WriteAllBytes((Join-Path $stage 'agent.mjs'),$runtime)
    $moduleJson = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__MODULES_B64__'))
    # Windows PowerShell 5.1 emits a JSON array as one pipeline object.
    # Assign first, then enumerate its contents to avoid a nested array.
    $decodedModules = ConvertFrom-Json -InputObject $moduleJson -ErrorAction Stop
    $moduleEntries = @($decodedModules | Where-Object { $null -ne $_ })
    $moduleNames = @('linkcore.js','core/performance.js','core/auth.js','core/agent.js','core/repository.js','core/viewer.js','core/workspace.js','core/admin.js','core/journal.js','core/features.js','agent-permission-policy.js','agent-channel.js','agent-toolbox.js','agent-autonomy.js','agent-binary.js','agent-rag.js','tools/path-approval.mjs','tools/path-control.mjs','tools/path-upload.mjs','tools/authorized-path-api.mjs','tools/repository-agent.mjs','remote-agent-protocol.js','tools/remote-agent-client.mjs','tools/workspace-terminal.mjs','package.json')
    if ($C.managedModules) {
      if ($moduleEntries.Count -ne $moduleNames.Count) { throw ('invalid_module_manifest: expected=' + $moduleNames.Count + ', actual=' + $moduleEntries.Count) }
      $seen = @{}
      foreach ($entry in $moduleEntries) {
        $name = [string]$entry.path
        if ($moduleNames -cnotcontains $name -or $seen.ContainsKey($name)) { throw 'invalid_module_path' }
        $seen[$name] = $true
        $data = [Convert]::FromBase64String([string]$entry.data)
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $hash = ([BitConverter]::ToString($sha.ComputeHash($data))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
        if ($hash -cne [string]$entry.sha256) { throw 'module_integrity_failed' }
        $target = Join-Path $stage $name
        [IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
        [IO.File]::WriteAllBytes($target,$data)
        if ($existing) {
          $parentPath = Split-Path -Parent (Join-Path $root $name)
          if ((Test-Path -LiteralPath $parentPath) -and ((Get-Item -LiteralPath $parentPath).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe_install_path' }
          Assert-RegularPath (Join-Path $root $name)
        }
      }
      # Validate executable ESM dependency closure in the isolated staging folder
      # before publishing any replacement files. No Agent startup or credentials.
      Push-Location -LiteralPath $stage
      try {
        & $node --input-type=module -e "for(const p of process.argv.slice(1)){if(p.endsWith('.js')||p.endsWith('.mjs'))await import('./'+p)}" @moduleNames 'agent.mjs'
        if ($LASTEXITCODE -ne 0) { throw 'agent_module_preflight_failed' }
      } finally { Pop-Location }
      $knownFiles += $moduleNames
    } elseif ($moduleEntries.Count -ne 0) { throw 'unexpected_modules' }
    $C | Add-Member -NotePropertyName port -NotePropertyValue $port
    $cfg | Add-Member -NotePropertyName deviceId -NotePropertyValue $deviceId
    $utf8 = [Text.UTF8Encoding]::new($false,$true)
    [IO.File]::WriteAllText((Join-Path $stage 'config.json'),($cfg | ConvertTo-Json -Depth 12 -Compress),$utf8)
    $start = @'
@echo off
chcp 65001 >nul
cd /d "%~dp0"
"%~dp0node.exe" "%~dp0agent.mjs" --supervise %*
pause
'@
    $stop = @'
@echo off
cd /d "%~dp0"
type nul > "%~dp0stop.request"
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
del /q "%~dp0node.exe" "%~dp0agent.mjs" "%~dp0config.json" "%~dp0__PAIR_TOKEN_FILE__" "%~dp0remote-credential.json" "%~dp0Cluster-Agent-Start.cmd" "%~dp0Cluster-Agent-Stop.cmd" "%~dp0stop.request" 2>nul
cd /d "%TEMP%"
del /q "%~f0" & rmdir "%~dp0" 2>nul
'@
    if ($C.managedModules) {
      $moduleCleanup = @($moduleNames | ForEach-Object { 'del /q "%~dp0' + ($_ -replace '/', '\') + '" 2>nul' })
      $moduleCleanup += 'rmdir "%~dp0core" 2>nul'
      $moduleCleanup += 'rmdir "%~dp0tools" 2>nul'
      $uninstall = $uninstall.Replace('cd /d "%TEMP%"', (($moduleCleanup -join "`r`n") + "`r`n" + 'cd /d "%TEMP%"'))
    }
    $uninstall=$uninstall.Replace('__PAIR_TOKEN_FILE__',[string]$C.pairTokenFile)
    $uninstall=$uninstall.Replace('__STOP_FIRST__',[string]$T.stopFirst).Replace('__REMOVE_CONFIRM__',[string]$T.removeConfirm)
    foreach ($item in @(@{name='Cluster-Agent-Start.cmd';body=$start},@{name='Cluster-Agent-Stop.cmd';body=$stop},@{name='Cluster-Agent-Uninstall.cmd';body=$uninstall})) { [IO.File]::WriteAllText((Join-Path $stage $item.name),($item.body -replace '(?<!\r)\n',"`r`n"),$utf8) }
    if (-not (Test-FreePort $port)) { throw 'port_in_use' }
    if ($existing) {
      if (@(Get-InstalledAgentProcess).Count -gt 0 -or (Test-Path -LiteralPath (Join-Path $root 'running.lock'))) { throw 'agent_still_running' }
      # Replace only owned files; preserve unrelated files and avoid renaming the
      # directory while an old CMD window is paused in that working directory.
      $backup = Join-Path $stage 'backup'
      [IO.Directory]::CreateDirectory($backup) | Out-Null
      $moved = @(); $installedFiles = @()
      try {
        foreach ($name in $knownFiles) {
          $target = Join-Path $root $name
          Assert-RegularPath $target
          [IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
          [IO.Directory]::CreateDirectory((Split-Path -Parent (Join-Path $backup $name))) | Out-Null
          if (Test-Path -LiteralPath $target) { [IO.File]::Move($target,(Join-Path $backup $name)); $moved += $name }
          [IO.File]::Move((Join-Path $stage $name),$target); $installedFiles += $name
        }
      } catch {
        try {
          foreach ($name in $installedFiles) { Remove-Item -LiteralPath (Join-Path $root $name) -Force }
          foreach ($name in $moved) { [IO.File]::Move((Join-Path $backup $name),(Join-Path $root $name)) }
        } catch { $preserveStage = $true; Write-Host ('Recovery backup: ' + $backup); throw }
        throw
      }
    } else {
      if (Test-Path -LiteralPath $root) { throw 'install_exists' }
      # Windows may temporarily hold the staging directory open after executing
      # node.exe or scanning downloaded files. Do not rename the entire directory.
      # Publish only the verified allowlisted files, without overwriting anything.
      [IO.Directory]::CreateDirectory($root) | Out-Null
      $installedFiles = @()
      $createdDirs = @()
      try {
        $rootItem = Get-Item -LiteralPath $root -Force
        if (-not $rootItem.PSIsContainer -or ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe_install_path' }
        foreach ($name in $knownFiles) {
          $source = Join-Path $stage $name
          $target = Join-Path $root $name
          $targetParent = Split-Path -Parent $target
          if (-not (Test-Path -LiteralPath $targetParent)) {
            [IO.Directory]::CreateDirectory($targetParent) | Out-Null
            $createdDirs += $targetParent
          }
          $parentItem = Get-Item -LiteralPath $targetParent -Force
          if (-not $parentItem.PSIsContainer -or ($parentItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe_install_path' }
          Assert-RegularPath $source
          if (Test-Path -LiteralPath $target) { throw 'install_file_exists' }
          $copied = $false
          for ($attempt = 0; $attempt -lt 5; $attempt++) {
            try { [IO.File]::Copy($source,$target,$false); $copied = $true; break }
            catch {
              if ((Test-Path -LiteralPath $target) -or $attempt -eq 4) { throw }
              Start-Sleep -Milliseconds (200 * ($attempt + 1))
            }
          }
          if (-not $copied) { throw 'install_copy_failed' }
          $installedFiles += $target
          if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash) { throw 'installed_integrity_failed' }
        }
      } catch {
        try {
          foreach ($target in $installedFiles) { Assert-RegularPath $target; Remove-Item -LiteralPath $target -Force }
          foreach ($dir in $createdDirs) { if (Test-Path -LiteralPath $dir) { [IO.Directory]::Delete($dir,$false) } }
          [IO.Directory]::Delete($root,$false)
        } catch { $preserveStage = $true; Write-Host ('Recovery staging: ' + $stage); throw }
        throw
      }
    }
    if ($existing) { Write-Host $T.updated } else { Write-Host $T.installed }
    if ($existing -and (Test-Path -LiteralPath $stage)) { Remove-Item -LiteralPath $stage -Recurse -Force }
    $setupLock.Dispose(); $setupLock=$null
    $agentArgs = @()
    if ($C.managedModules -eq $true -and $T.psConsent) {
      $psAnswer = Read-Host ($T.psConsent + ' [Y/N]')
      if ($psAnswer -match '^[Yy]$') { $agentArgs += '--enable-ps-diagnostics' }
    }
    if ($C.managedModules -eq $true -and $T.terminalConsent -and $C.nativeTerminalPackage) {
      $terminalAnswer = Read-Host ($T.terminalConsent + ' [Y/N]')
      if ($terminalAnswer -match '^[Yy]$') {
        $ptyStage = $null
        try {
          # Prefer the installed managed Node runtime and an explicitly located npm CLI.
          $npm = Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
          $npmCli = $null
          if ($npm) {
            $candidate = Join-Path (Split-Path -Parent $npm.Source) 'node_modules\npm\bin\npm-cli.js'
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { $npmCli = $candidate }
          }
          if (-not $npmCli) {
            # Obtain the matching official portable Node distribution (contains npm).
            # Verify the archive against the official checksum and verify its node.exe against the pinned runtime hash.
            $ptyStage = Join-Path $parent ('.pty-setup-' + [Guid]::NewGuid().ToString('N'))
            New-Item -ItemType Directory -Path $ptyStage -ErrorAction Stop | Out-Null
            $baseUrl = $C.nodeOrigin + '/v' + $C.nodeVersion
            $zipName = 'node-v' + $C.nodeVersion + '-win-' + $arch + '.zip'
            $zipPath = Join-Path $ptyStage $zipName
            $sums = Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/SHASUMS256.txt') -MaximumRedirection 0 -TimeoutSec $C.nativeTerminalTimeoutSec
            $pattern = '^([0-9a-fA-F]{64})\s+' + [regex]::Escape($zipName) + '$'
            $matchesForArchive = @($sums.Content -split '\r?\n' | Where-Object { $_ -match $pattern })
            if ($matchesForArchive.Count -ne 1) { throw 'native_terminal_archive_checksum_missing' }
            $zipHash = ($matchesForArchive[0] -split '\s+')[0].ToLowerInvariant()
            Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/' + $zipName) -OutFile $zipPath -MaximumRedirection 0 -TimeoutSec $C.nativeTerminalTimeoutSec
            if ((Get-Item -LiteralPath $zipPath).Length -gt $C.nativeTerminalMaxBytes -or (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $zipHash) { throw 'native_terminal_archive_integrity_failed' }
            Expand-Archive -LiteralPath $zipPath -DestinationPath $ptyStage -ErrorAction Stop
            $nodeFolder = Join-Path $ptyStage ([IO.Path]::GetFileNameWithoutExtension($zipName))
            if ((Get-FileHash -LiteralPath (Join-Path $nodeFolder 'node.exe') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'native_terminal_runtime_integrity_failed' }
            $npmCli = Join-Path $nodeFolder 'node_modules\npm\bin\npm-cli.js'
          }
          if (-not (Test-Path -LiteralPath $npmCli -PathType Leaf)) { throw 'native_terminal_npm_missing' }
          & (Join-Path $root 'node.exe') $npmCli install --prefix $root --no-save --package-lock=false --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ $C.nativeTerminalPackage
          if ($LASTEXITCODE -ne 0) { throw 'native_terminal_install_failed' }
          # Loading the actual native binding is mandatory; folder existence alone is insufficient.
          Push-Location -LiteralPath $root
          try {
            & (Join-Path $root 'node.exe') --input-type=module -e "const m=await import('./tools/workspace-terminal.mjs'); const r=await m.inspectNativePty(); console.log('PTY: '+r.reason); if(!r.pty)process.exit(1)"
            if ($LASTEXITCODE -ne 0) { throw 'native_terminal_probe_failed' }
          } finally { Pop-Location }
        } catch { Write-Warning ($T.terminalUnavailable + ' (' + $_.Exception.Message + ')') }
        finally { if ($ptyStage -and (Test-Path -LiteralPath $ptyStage)) { Remove-Item -LiteralPath $ptyStage -Recurse -Force -ErrorAction SilentlyContinue } }
      }
    }
    & (Join-Path $root 'node.exe') (Join-Path $root 'agent.mjs') --supervise @agentArgs
    if ($LASTEXITCODE -ne 0) { throw 'agent_start_failed' }
  } finally {
    if (-not $preserveStage -and (Test-Path -LiteralPath $stage)) { try { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction Stop } catch { Write-Warning ('Temporary setup cleanup deferred: ' + $stage) } }
  }
} catch { if ($T) { Write-Host $T.setupFailed } else { Write-Host 'Local Agent setup failed.' }; Write-Host $_.Exception.Message; exit 1 } finally { if ($setupLock) { $setupLock.Dispose() } }
