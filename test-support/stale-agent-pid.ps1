$ErrorActionPreference = 'Stop'
$tokens=$null; $errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '../tools/ps-setup.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'invalid_installer' }
$fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-StaleAgentCandidate'},$true)
if (-not $fn) { throw 'missing_identity_guard' }
. ([scriptblock]::Create($fn.Extent.Text))
$node='C:\ClusterNote\LocalAgent\node.exe'
Assert-StaleAgentCandidate $null $node
Assert-StaleAgentCandidate ([pscustomobject]@{Name='System';ExecutablePath=$null;CommandLine=$null}) $node
Assert-StaleAgentCandidate ([pscustomobject]@{Name='node.exe';ExecutablePath='C:\Other\node.exe';CommandLine=$null}) $node
foreach ($case in @(
  @{candidate=[pscustomobject]@{Name='node.exe';ExecutablePath=$null;CommandLine=$null};error='agent_identity_unverifiable'},
  @{candidate=[pscustomobject]@{Name='node.exe';ExecutablePath=$node;CommandLine=$null};error='agent_identity_unverifiable'},
  @{candidate=[pscustomobject]@{Name='node.exe';ExecutablePath=$node;CommandLine='agent.mjs'};error='agent_identity_mismatch'}
)) {
  $actual=$null
  try { Assert-StaleAgentCandidate $case.candidate $node } catch { $actual=$_.Exception.Message }
  if ($actual -ne $case.error) { throw "Unexpected identity result: $actual" }
}
Write-Host 'Stale PID identity regression passed'
