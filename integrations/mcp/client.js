(function(root){
  "use strict";
  const VERSION="2026-07-28";
  function create(options){
    const cfg=options||{}, base=String(cfg.baseUrl||"").replace(/\/+$/,"");
    const fetcher=cfg.fetch||root.fetch;
    if(!base||typeof fetcher!=="function")throw new TypeError("baseUrl and fetch are required");
    let sequence=0;
    async function token(){
      const value=typeof cfg.accessToken==="function"?await cfg.accessToken():cfg.accessToken;
      if(typeof value!=="string"||!value.trim())throw new Error("signed_in_access_token_required");
      return value.trim();
    }
    async function rest(method,path,body){
      const bearer=await token();
      const response=await fetcher(base+"/api/v1/"+path.replace(/^\//,""),{
        method,headers:{Authorization:"Bearer "+bearer,Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json"})},
        ...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store"
      });
      const payload=await response.json().catch(()=>({error:"invalid_server_response"}));
      if(!response.ok)throw Object.assign(new Error(payload.detail||payload.error||("http_"+response.status)),{status:response.status,code:payload.error||"request_failed"});
      return payload;
    }
    async function mcp(method,params,toolName){
      const bearer=await token(),id=++sequence;
      const request={jsonrpc:"2.0",id,method,params:Object.assign({},params||{},{
        _meta:{"io.modelcontextprotocol/protocolVersion":VERSION,"io.modelcontextprotocol/clientCapabilities":{}}
      })};
      const headers={Authorization:"Bearer "+bearer,"Content-Type":"application/json",Accept:"application/json","MCP-Protocol-Version":VERSION,"Mcp-Method":method};
      if(toolName)headers["Mcp-Name"]=toolName;
      const response=await fetcher(base,{method:"POST",headers,body:JSON.stringify(request),cache:"no-store"});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw Object.assign(new Error(payload.error?.message||("http_"+response.status)),{status:response.status});
      if(payload.error)throw Object.assign(new Error(payload.error.message||"mcp_error"),{code:payload.error.code,data:payload.error.data});
      return payload.result;
    }
    return Object.freeze({
      version:"0.2.0",
      discover:()=>mcp("server/discover",{}),
      listTools:()=>mcp("tools/list",{}),
      callTool:(name,args)=>mcp("tools/call",{name,arguments:args||{}},name),
      readCatalog:()=>mcp("resources/read",{uri:"quolab://ecosystem/catalog"},"quolab://ecosystem/catalog"),
      ecosystem:()=>rest("GET","ecosystem"),
      resources:()=>rest("GET","resources"),
      resourceStatus:()=>rest("GET","resources/status"),
      runtimeStatus:()=>rest("GET","runtime/status"),
      operatorStatus:()=>rest("GET","operator/status"),
      prepareCircuitResearcher:circuit=>rest("POST","circuit-researcher/prepare",{circuit}),
      importCircuitResearcherCode:sourceCode=>rest("POST","circuit-researcher/import-code",{source_code:sourceCode}),
      executePython:(code,requestId)=>rest("POST","runtime/execute",{code,request_id:requestId}),
      createCircuit:input=>rest("POST","quantum/circuits",input),
      circuit:id=>rest("GET","quantum/circuits/"+encodeURIComponent(id)),
      updateCircuit:(id,patch)=>rest("PATCH","quantum/circuits/"+encodeURIComponent(id),patch),
      runCircuit:(id,requestId)=>rest("POST","quantum/circuits/"+encodeURIComponent(id)+"/run",{request_id:requestId}),
      createNotebook:input=>rest("POST","quantum/notebooks",input),
      notebook:id=>rest("GET","quantum/notebooks/"+encodeURIComponent(id)),
      updateNotebook:(id,patch)=>rest("PATCH","quantum/notebooks/"+encodeURIComponent(id),patch),
      executeNotebookCell:(id,cellId,requestId)=>rest("POST","quantum/notebooks/"+encodeURIComponent(id)+"/cells/"+encodeURIComponent(cellId)+"/execute",{request_id:requestId}),
      connectors:kind=>rest("GET","connectors"+(kind?"?service_kind="+encodeURIComponent(kind):"")),
      testAIConnector:id=>rest("POST","connectors/"+encodeURIComponent(id)+"/test-ai",{}),
      proposeConnectorAssignment:proposal=>rest("POST","connectors/assignment-proposals",proposal),
      connectorProposals:status=>rest("GET","connectors/assignment-proposals"+(status?"?status="+encodeURIComponent(status):"")),
      puzzleApps:(query,limit)=>rest("GET","puzzle/apps?"+new URLSearchParams({...(query?{query}:{}),...(limit?{limit:String(limit)}:{})}).toString()),
      puzzleApp:id=>rest("GET","puzzle/apps/"+encodeURIComponent(id)),
      runPuzzleApp:(id,requestId)=>rest("POST","puzzle/apps/"+encodeURIComponent(id)+"/run",{request_id:requestId}),
      projectResources:(query,kind,limit)=>rest("GET","projects/resources?"+new URLSearchParams({...(query?{query}:{}),...(kind?{kind}:{}),...(limit?{limit:String(limit)}:{})}).toString()),
      activity:(artifactId,limit)=>rest("GET","activity?"+new URLSearchParams({...(artifactId?{artifact_id:artifactId}:{}),...(limit?{limit:String(limit)}:{})}).toString()),
      workspaces:()=>rest("GET","workspaces"),
      createWorkspace:input=>rest("POST","workspaces",input),
      artifacts:workspaceId=>rest("GET","workspaces/"+encodeURIComponent(workspaceId)+"/artifacts"),
      createArtifact:(workspaceId,input)=>rest("POST","workspaces/"+encodeURIComponent(workspaceId)+"/artifacts",input),
      artifact:id=>rest("GET","artifacts/"+encodeURIComponent(id)),
      updateArtifact:(id,patch)=>rest("PATCH","artifacts/"+encodeURIComponent(id),patch),
      proposeShare:(id,proposal)=>rest("POST","artifacts/"+encodeURIComponent(id)+"/share-proposals",proposal),
      shareProposals:status=>rest("GET","share-proposals"+(status?"?status="+encodeURIComponent(status):"")),
      createAppDraft:input=>rest("POST","apps/drafts",input),
      appDraft:id=>rest("GET","apps/drafts/"+encodeURIComponent(id)),
      updateAppDraft:(id,patch)=>rest("PATCH","apps/drafts/"+encodeURIComponent(id),patch),
      appStudioUrl:id=>rest("POST","apps/drafts/"+encodeURIComponent(id)+"/open-url",{}),
      testAppDraft:(id,requestId)=>rest("POST","apps/drafts/"+encodeURIComponent(id)+"/test",{request_id:requestId}),
      submitAppDraft:(id,agent)=>rest("POST","apps/drafts/"+encodeURIComponent(id)+"/submit",{agent}),
      appSubmission:id=>rest("GET","apps/drafts/"+encodeURIComponent(id)+"/submission"),
      pendingPuzzleSubmissions:limit=>rest("GET","puzzle/submissions"+(limit?"?limit="+encodeURIComponent(limit):"")),
      pendingPuzzleSubmission:id=>rest("GET","puzzle/submissions/"+encodeURIComponent(id)),
      reviewPuzzleSubmission:(id,decision,reason)=>rest("POST","puzzle/submissions/"+encodeURIComponent(id)+"/review",{decision,reason})
    });
  }
  const api=Object.freeze({create,version:"0.2.0",protocolVersion:VERSION});
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.QuOLabNexusMCPClient=api;
})(typeof globalThis!=="undefined"?globalThis:this);
