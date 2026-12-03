import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {releaseMatch,releaseDiagnostic,aiDiagnostic,diagnosticText} from "../agent-diagnostics.js";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("release identity requires matching frontend and worker versions",()=>{
 assert.ok(releaseMatch({version:CORE.version}));
 assert.equal(releaseMatch({version:"0.0.79"}),false);
 assert.equal(releaseMatch(null),false);
 const id="cacb1e8b-80d1-4393-bcc4-830c3e33ca69";
 const d=releaseDiagnostic({version:CORE.version,workerVersion:id});
 assert.equal(d.workerVersion,id);assert.equal(releaseDiagnostic({version:"sk-private",workerVersion:"sk-private"}).workerVersion,null);
 assert.ok(diagnosticText({...aiDiagnostic(502,{error:"provider_unavailable"}),...d}).includes("FE "+CORE.version+" · BE "+CORE.version));
});
test("verify preflight precedes authenticated key request and version metadata is configured",()=>{
 const s=read("ai-agent-config.js");
 assert.ok(s.indexOf('CORE.apiOrigin+"/version"')<s.indexOf('withAgentLogin({sub:owner'));
 assert.match(s,/!releaseMatch\(meta\)/);
 assert.match(read("server/wrangler.toml"),/\[version_metadata\]\s+binding = "CF_VERSION_METADATA"/);
 assert.match(read("server/worker.js"),/path==="\/version"/);
});
