// Worker boundary. Credentials and account verification stay outside the Plugin.
export async function routeProStorage(req,{owner,access,databaseUrl,enabled,connect}){
 if(!owner||owner.role!=="user")return Response.json({error:"unauthorized"},{status:401});
 const account=await access(owner.sub);
 if(!account?.member||account.blocked)return Response.json({error:"member_required"},{status:403});
 if(!enabled||!databaseUrl)return Response.json({error:"pro_unavailable"},{status:503});
 const {handleProStorage}=await import("../Plugins/Pro/server.js");
 return handleProStorage(req,{owner:owner.sub,sql:connect(databaseUrl)});
}
