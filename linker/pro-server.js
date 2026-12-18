// Worker boundary. Credentials and account verification stay outside the Plugin.
export async function routeProStorage(req,{owner,access,databaseUrl,enabled,connect}){
 if(!owner||owner.role!=="user")return Response.json({error:"unauthorized"},{status:401});
 const account=await access(owner.sub);
 if(!account?.member||account.blocked)return Response.json({error:"member_required"},{status:403});
 if(!enabled||!databaseUrl)return Response.json({error:"pro_unavailable"},{status:503});
 const {handleProStorage}=await import("../Plugins/Pro/server.js");
 return handleProStorage(req,{owner:owner.sub,sql:connect(databaseUrl)});
}

// An existing Basic/Drive grant is never accepted here. Membership is checked before
// establishing the independent Pro connection, on every call.
export async function routeProAgent(req,{principal,access,databaseUrl,enabled,connect,sign}){
 const path=new URL(req.url).pathname,role=path==="/mcp/pro"?"pro_agent":"user";
 if(!principal||principal.role!==role||typeof principal.sub!=="string"||!principal.sub)return Response.json({error:"unauthorized"},{status:401});
 const account=await access(principal.sub);
 if(!account?.member||account.blocked)return Response.json({error:"member_required"},{status:403});
 if(!enabled||!databaseUrl)return Response.json({error:"pro_unavailable"},{status:503});
 const {handleProAgent}=await import("../Plugins/Pro/agent-server.js");
 return handleProAgent(req,{principal,sql:connect(databaseUrl),sign});
}
