import test from "node:test";
import assert from "node:assert/strict";
import worker,{sanitize,validFeedback,validAdminSettings,validLogRange} from "../worker.js";
const env={APP_ORIGIN:"https://xcxc84584-prog.github.io",DATABASE_URL:"postgresql://test:test@example.invalid/db",SESSION_SECRET:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="};
test("reject cross-origin access",async()=>{const r=await worker.fetch(new Request("https://api.test/admin/users",{headers:{Origin:"https://other.test"}}),env);assert.equal(r.status,403)});
test("reject unsigned admin and user calls",async()=>{for(const p of ["/admin/users","/user/logs"]){const r=await worker.fetch(new Request("https://api.test"+p),env);assert.equal(r.status,401)}});
test("CORS permits configured origin",async()=>{const r=await worker.fetch(new Request("https://api.test/user/logs",{method:"OPTIONS",headers:{Origin:env.APP_ORIGIN}}),env);assert.equal(r.status,204);assert.equal(r.headers.get("Access-Control-Allow-Origin"),env.APP_ORIGIN)});
test("sanitize strips extra fields and bounds usage",()=>{const now=Date.now(),e={id:"6ec10d09-2731-4aaa-8fbc-a646d47448bd",ts:new Date(now).toISOString(),kind:"usage",event:"foreground",durationMs:120000,owner:"forged",path:"private"};const row=sanitize(e,now);assert.equal(row.duration_ms,60000);assert.equal("owner" in row,false);assert.equal("path" in row,false);assert.equal(sanitize({...e,event:"C:/private/file"},now),null)});

test("feedback validates rating and payload bounds",()=>{const b={id:"6ec10d09-2731-4aaa-8fbc-a646d47448bd",rating:5,subject:"Subject",content:"Message"};assert.equal(validFeedback(b),true);for(const rating of [0,6,1.5,"5"])assert.equal(validFeedback({...b,rating}),false);assert.equal(validFeedback({...b,subject:" "}),false);assert.equal(validFeedback({...b,content:"x".repeat(2001)}),false)});
test("feedback routes require authentication",async()=>{for(const [p,method] of [["/user/feedback","POST"],["/admin/feedback","GET"],["/admin/feedback/history","GET"]])assert.equal((await worker.fetch(new Request("https://api.test"+p,{method}),env)).status,401)});

test("performance endpoints reject unauthenticated calls",async()=>{for(const [p,method] of [["/user/performance","POST"],["/admin/performance/latest","GET"],["/admin/performance/history","GET"],["/admin/performance/chart","GET"]])assert.equal((await worker.fetch(new Request("https://api.test"+p,{method}),env)).status,401)});

test("unified log endpoints require admin authentication",async()=>{for(const p of ["/admin/log-view/users","/admin/log-view/records"])assert.equal((await worker.fetch(new Request("https://api.test"+p),env)).status,401)});

test("mailbox detail, state and snapshots reject unsigned access",async()=>{for(const [p,method] of [["/admin/feedback/detail","GET"],["/admin/feedback/state","PUT"],["/admin/feedback/attachments","GET"]])assert.equal((await worker.fetch(new Request("https://api.test"+p,{method}),env)).status,401)});

test("admin settings and reset require authentication",async()=>{for(const [p,method] of [["/admin/settings","GET"],["/admin/settings","PUT"],["/admin/logs/reset","POST"]])assert.equal((await worker.fetch(new Request("https://api.test"+p,{method}),env)).status,401)});
test("settings validation rejects invalid or incomplete values",()=>{const b={retention_days:1,log_poll_seconds:15,read_attachment_hours:24};assert.equal(validAdminSettings(b),true);for(const p of [{retention_days:0},{log_poll_seconds:0},{log_poll_seconds:"15"},{read_attachment_hours:0},{read_attachment_hours:25}])assert.equal(validAdminSettings({...b,...p}),false);assert.equal(validAdminSettings({retention_days:1}),false)});

test("non-usage logs retain bounded request and UI duration",()=>{const now=Date.now(),base={id:"6ec10d09-2731-4aaa-8fbc-a646d47448bd",ts:new Date(now).toISOString(),event:"permission_http"};for(const kind of ["http","ui","error","storage"]){assert.equal(sanitize({...base,kind,durationMs:123},now).duration_ms,123);assert.equal(sanitize({...base,kind,durationMs:-5},now).duration_ms,0);assert.equal(sanitize({...base,kind,durationMs:1.5},now).duration_ms,null)}});

test("admin range validation is canonical, ordered and bounded",()=>{const start="2026-12-08T00:00:00.000Z",end="2026-12-09T00:00:00.000Z";assert.equal(validLogRange(start,end),true);assert.equal(validLogRange(end,start),false);assert.equal(validLogRange("2026-02-30T00:00:00.000Z",end),false);assert.equal(validLogRange("2024-01-01T00:00:00.000Z",end),false);assert.equal(validLogRange(null,end),false)});
test("range export and active users endpoints remain admin-only",async()=>{for(const path of ["/admin/log-view/records?scope=global&all=1&export=1&from=2026-12-08T00:00:00.000Z&before=2026-12-09T00:00:00.000Z","/admin/performance/chart?metric=activeUsers&hours=1"])assert.equal((await worker.fetch(new Request("https://api.test"+path),env)).status,401)});

test("registered-user history remains administrator-only",async()=>{assert.equal((await worker.fetch(new Request("https://api.test/admin/performance/chart?metric=registeredUsers&hours=1"),env)).status,401)});

test("account lists cannot be read or mutated by unsigned requests",async()=>{for(const method of ["GET","PUT"])assert.equal((await worker.fetch(new Request("https://api.test/admin/accounts",{method}),env)).status,401);assert.equal((await worker.fetch(new Request("https://api.test/user/membership"),env)).status,401)});
