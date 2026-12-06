# Workspace native terminal

The Local Agent uses node-pty (Windows ConPTY), not a subprocess per command. The browser loads pinned xterm and fit modules only on opening the terminal. Native dependency installation is deliberately not silent: the existing installer ships a standalone Node executable without npm. On a Windows 10 1809+ / Windows 11 machine with Node.js 22 and npm installed, stop the Local Agent, install the pinned native package into the existing Local Agent folder using npm, then restart it:

```powershell
npm install --prefix "$env:LOCALAPPDATA\ClusterNote\LocalAgent" --no-save --no-audit --no-fund node-pty@1.1.0
```

Native compilation may require Visual Studio C++ build tools if no matching prebuilt binary exists. The browser does not send credentials or command output to telemetry. A live full-operation grant is required. Session buffers are bounded, revoked/idle sessions are killed, and closing a root or disconnecting closes its sessions. The automated session tests use an injected PTY; an actual Windows interactive smoke test is still required.

The managed installer now offers an opt-in PTY package installation when npm is available. It pins the package and disables lifecycle scripts. If the machine has no npm, installation of the base Local Agent still succeeds; the native terminal remains unavailable until its dependency is installed. Windows CI runs a real interactive PowerShell smoke test with the pinned prebuilt package.

### Portable installer repair
The opt-in installer can now obtain the matching official Node distribution with npm if a global npm installation is unavailable. It verifies the archive using the official checksum and the contained Node executable against the existing pinned hash, runs npm with lifecycle scripts disabled using the managed Node runtime, then checks that the actual node-pty binding loads. This still requires network access, a supported Windows architecture, and a compatible ConPTY runtime. The installer does not silently replace an unavailable terminal with a one-shot command runner.
