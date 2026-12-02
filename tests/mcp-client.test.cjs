const assert=require("node:assert/strict");
const {create}=require("../integrations/mcp/client.js");
(async()=>{
 const calls=[];
 const client=create({baseUrl:"https://api.example.test/functions/v1/quolab-nexus-mcp",accessToken:()=>"signed-user-jwt",fetch:async(url,options)=>{
  calls.push({url,options});
  return{ok:true,status:200,json:async()=>options.headers["MCP-Protocol-Version"]?{jsonrpc:"2.0",id:1,result:{tools:[]}}:{ok:true,data:{id:"draft-1"}}};
 }});
 await client.listTools();
 assert.equal(calls[0].options.headers["MCP-Protocol-Version"],"2026-07-28");
 assert.equal(calls[0].options.headers["Mcp-Method"],"tools/list");
 assert.equal(calls[0].options.headers.Authorization,"Bearer signed-user-jwt");
 await client.callTool("quolab.app.create_draft",{name:"Example"});
 assert.equal(calls[1].options.headers["Mcp-Name"],"quolab.app.create_draft");
 const body=JSON.parse(calls[1].options.body);
 assert.equal(body.method,"tools/call");assert.equal(body.params.name,"quolab.app.create_draft");
 await client.createAppDraft({name:"Draft"});
 assert.equal(calls[2].url,"https://api.example.test/functions/v1/quolab-nexus-mcp/api/v1/apps/drafts");
 assert.equal(calls[2].options.method,"POST");
 await client.runtimeStatus();
 assert.equal(calls[3].url,"https://api.example.test/functions/v1/quolab-nexus-mcp/api/v1/runtime/status");
 await client.executePython("print(42)","request-42");
 assert.equal(calls[4].url,"https://api.example.test/functions/v1/quolab-nexus-mcp/api/v1/runtime/execute");
 assert.equal(calls[4].options.method,"POST");
 assert.deepEqual(JSON.parse(calls[4].options.body),{code:"print(42)",request_id:"request-42"});
 const missing=create({baseUrl:"https://api.example.test",fetch:async()=>{throw new Error("should not fetch");}});
 await assert.rejects(()=>missing.resources(),/signed_in_access_token_required/);
 console.log("QuOLab MCP client SDK REST and protocol header tests passed.");
})().catch(error=>{console.error(error);process.exitCode=1;});
