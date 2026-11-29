import test from "node:test";
import assert from "node:assert/strict";
import worker,{sanitize} from "../worker.js";
const env={APP_ORIGIN:"https://xcxc84584-prog.github.io",DATABASE_URL:"postgresql://test:test@example.invalid/db",SESSION_SECRET:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="};
test("reject cross-origin access",async()=>{const r=await worker.fetch(new Request("https://api.test/admin/users",{headers:{Origin:"https://other.test"}}),env);assert.equal(r.status,403)});
test("reject unsigned admin and user calls",async()=>{for(const p of ["/admin/users","/user/logs"]){const r=await worker.fetch(new Request("https://api.test"+p),env);assert.equal(r.status,401)}});
test("CORS permits configured origin",async()=>{const r=await worker.fetch(new Request("https://api.test/user/logs",{method:"OPTIONS",headers:{Origin:env.APP_ORIGIN}}),env);assert.equal(r.status,204);assert.equal(r.headers.get("Access-Control-Allow-Origin"),env.APP_ORIGIN)});
test("sanitize strips extra fields and bounds usage",()=>{const now=Date.now(),e={id:"6ec10d09-2731-4aaa-8fbc-a646d47448bd",ts:new Date(now).toISOString(),kind:"usage",event:"foreground",durationMs:120000,owner:"forged",path:"private"};const row=sanitize(e,now);assert.equal(row.duration_ms,60000);assert.equal("owner" in row,false);assert.equal("path" in row,false);assert.equal(sanitize({...e,event:"C:/private/file"},now),null)});
