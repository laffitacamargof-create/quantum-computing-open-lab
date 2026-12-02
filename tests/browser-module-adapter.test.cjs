const assert=require("node:assert/strict");
const {create}=require("../integrations/domain-adapters/browser-module-adapter.js");
const fs=require("node:fs");
const agentSource=fs.readFileSync("quolab-nexus-agent.js","utf8");
const shellSource=fs.readFileSync("index.html","utf8");
(async()=>{
 const calls=[];
 const api=create({
  getFrame:()=>null,
  inspect:async()=>({active_tool:"architect",tools:[{id:"architect",loaded:true,outputs:["0.5"]},{id:"architect-pro",loaded:false}]}),
  executeUIAction:action=>{calls.push(action);return{ok:true,message:"control activated"};}
 });
 assert.equal(api.version,"1.1.0");
 assert.ok(api.modules.includes("circuit-researcher"));
 assert.ok(agentSource.includes("circuit-researcher"));
 assert.match(shellSource,/screen-circuit-researcher/);
 assert.match(shellSource,/QUOLAB_RESEARCH_RETURN/);
 const researcher=fs.readFileSync("quolab-nexus-circuit-researcher.html","utf8");
 assert.match(researcher,/QUOLAB_RESEARCH_AGENT_ACTION/);
 assert.match(researcher,/btn-return-save/);
 assert.match(researcher,/getResearchSnapshot/);
 assert.match(researcher,/parseFrameworkCode/);
 assert.match(researcher,/Founder CPU/);
 assert.match(shellSource,/browser-module-adapter\.js/);
 assert.match(shellSource,/QuOLabNexusDomainAdapter\.create/);
 assert.match(shellSource,/requestNativeOperatorPlan/);
 assert.ok(shellSource.includes('/operator/plan'));
 assert.match(shellSource,/case 'domain_operation'/);
 assert.match(shellSource,/domain_operation/);
 assert.match(shellSource,/adapter\.execute/);
 const modulePages=["quolab-nexus-projects.html","quolab-nexus-architect.html","quolab-nexus-quantum-notebook.html","quolab-nexus-quantum-puzzle.html","quolab-nexus-app-studio.html","quolab-nexus-connectors.html","quolab-nexus-help.html","quolab-nexus-account.html","quolab-nexus-founder.html"];
 const shellBuild=(shellSource.match(/const NEXUS_BUILD = '([^']+)'/)||[])[1];
 assert.ok(shellBuild);
 for(const page of modulePages){
  const source=fs.readFileSync(page,"utf8");
  assert.equal((source.match(/NEXUS_MODULE_BUILD='([^']+)'/)||[])[1],shellBuild,page+" cache build must match shell");
 }
 assert.equal((await api.inspect("architect")).loaded,true);
 assert.equal((await api.inspect("architect-pro")).loaded,false);
 const ui=await api.execute({module:"quantum-puzzle",operation:"ui_action",arguments:{operation:"click",selector:"#searchInput"}});
 assert.equal(ui.ok,true);assert.equal(calls[0].screen,"quantum-puzzle");
 const importUnloaded=await api.execute({module:"circuit-researcher",operation:"import_code",arguments:{sourceCode:"from qiskit import QuantumCircuit\\nqc=QuantumCircuit(2)\\nqc.h(0)"}});
 assert.equal(importUnloaded.ok,false);assert.match(importUnloaded.message,/not loaded/i);
 await assert.rejects(()=>api.execute({module:"circuit-researcher",operation:"import_code",arguments:{sourceCode:""}}),/invalid_research_source_code/);
 const researcherUnloaded=await api.execute({module:"circuit-researcher",operation:"load_circuit",arguments:{circuit:{n:2,gates:[{g:"H",t:[0]},{g:"CX",c:[0],t:[1]}]}}});
 assert.equal(researcherUnloaded.ok,false);assert.match(researcherUnloaded.message,/not loaded/i);
 await assert.rejects(()=>api.execute({module:"circuit-researcher",operation:"load_circuit",arguments:{circuit:{n:9,gates:[]}}}),/invalid_research_circuit/);
 await assert.rejects(()=>api.execute({module:"circuit-researcher",operation:"set_step",arguments:{step:-1}}),/invalid_research_step/);
 const unloaded=await api.execute({module:"architect",operation:"set_code",arguments:{code:"qc.h(0)"}});
 assert.equal(unloaded.ok,false);assert.match(unloaded.message,/not loaded/i);
 await assert.rejects(()=>api.execute({module:"nexus-connectors",operation:"set_code",arguments:{code:"x"}}),/operation_not_supported/);
 await assert.rejects(()=>api.execute({module:"architect-pro",operation:"set_code",arguments:{code:"x"}}),/invalid_code/);
 await assert.rejects(()=>api.execute({module:"architect-pro",operation:"set_code",arguments:{code:"qc.h(0)"}}),/invalid_code/);
 const notebookUnloaded=await api.execute({module:"architect-pro",operation:"set_code",arguments:{cellIndex:0,code:"qc.h(0)"}});
 assert.equal(notebookUnloaded.ok,false);assert.match(notebookUnloaded.message,/not loaded/i);
 const seq=await api.executeSequence([
  {module:"quantum-puzzle",operation:"ui_action",arguments:{operation:"click",selector:"#searchInput"}},
  {module:"architect",operation:"set_code",arguments:{code:"qc.h(0)"}},
  {module:"quantum-puzzle",operation:"ui_action",arguments:{operation:"click",selector:"#searchInput"}}
 ]);
 assert.equal(seq.completed,false);assert.equal(seq.partial,true);assert.equal(seq.receipts.length,2);
 console.log("Browser domain adapter module routing, guardrails, receipts and stop-on-failure tests passed.");
})().catch(error=>{console.error(error);process.exitCode=1;});
