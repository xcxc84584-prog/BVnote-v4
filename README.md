# Cluster Note

Static ES modules. Version authority: release.json; generated runtime identity: linkcore.js. Serve using HTTPS or localhost, not file://. Configure a Google OAuth Web Client ID in CORE.googleClientId and register the exact authorized JavaScript origins (including GitHub Pages origin if used). No client secret is required or should be committed. Google Identity Services access token is used only to retrieve Google userinfo; tokens are not persisted. This is local account association, not a server security boundary; OS users can access the folder and manifest. No cloud document upload. Folder picker requires a compatible secure-context browser (typically desktop Chromium); unsupported mobile browsers show a message, no fake storage fallback. Directory handle is saved in IndexedDB, permission may need renewed user gesture. Only select a dedicated folder. Manifest is checked before reuse. Logout clears session state, not folder or saved preferences. Reauthentication required on reload. Google branded button and color-picker spectrum are intentional exceptions to global palette colors. Main page currently only confirms storage initialization. Run npm test and serve e.g. npx http-server . -p 8080.

## Activity journal
Per-account IndexedDB journal keyed by Google subject. Foreground time checkpointed every 15 seconds, on visibility changes and logout; abrupt termination can lose a final interval. Only whitelisted UI identifiers and explicit HTTP status metadata are recorded; no document contents, credentials, URLs or input text. Own-account query/export only at app level, not a security boundary against local browser access. Activity metadata sync is enabled by default for new Google sign-ins; users can disable future sync in the activity journal settings. Document contents are not uploaded. Future server adapter syncOwnEvents requires explicit invocation, authenticated server-side owner derivation, consent/notice, retention policy, admin authorization and event-ID deduplication. HTTP telemetry covers instrumented app requests, not all browser or Google SDK traffic; pre-auth failures are not attributed to an account. Journal is browser-local, separate from selected folder.

## Unified release and Cloudflare Worker

Change only release.json, then run `npm run release:sync` at repository root and commit the generated changes. CI must pass before merging. The Worker reads the same generated CORE.version as the frontend.

Cloudflare Workers Builds dashboard (cluster-note-api > Settings > Builds):
- Production branch: main
- Root directory: server
- Build command: npm run release:check
- Deploy command: npm run deploy
- Build watch paths: include repository root release.json, scripts/**, linkcore.js, core/** and server/** (or leave unrestricted).
- Keep existing secrets, database bindings, durable object migration and account authorization.

Manual deployment from repository root:
```sh
npm run release:check
npm install --prefix server
npm --prefix server run deploy:dry-run
npm --prefix server run deploy
```

The deployment guard rejects drift rather than silently changing the release during deployment. Check the deployed Worker /version endpoint against release.json and verify /health before declaring production ready. GitHub Pages and Workers are independently deployed; matching source versions do not guarantee simultaneous activation.

## Unified Agent CLI
Run `npm run cluster -- --help` or `node cli/cluster.mjs --help`. Use `npm link` in a local checkout for the cluster executable. Existing authorization tokens and scopes remain required. Examples: `cluster tools`, `cluster devices`, `cluster repo context DEVICE`, `cluster repo list DEVICE`, `cluster ps run DEVICE "Get-Date" --confirm`. Legacy CLI entry points remain supported through the mcp, storage, permission and local subcommands.
