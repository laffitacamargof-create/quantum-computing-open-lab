const assert=require("node:assert/strict");
const adapter=require("../integrations/operator/operator-adapter.js");
(async()=>{
 let directCalls=0;
 const direct=adapter.create({fetch:async()=>{throw new Error("must not be called");}});
 const fallback=await direct.run({goal:"create notebook"},async()=>{directCalls++;return{ok:true,source:"large_model_direct"};});
 assert.equal(fallback.mode,"direct");assert.equal(fallback.result.source,"large_model_direct");

 const good=adapter.create({endpoint:"https://operator.example",apiKey:"test",fetch:async(url,options)=>{
  assert.equal(url,"https://operator.example/v1/operate");assert.equal(options.method,"POST");
  return{ok:true,json:async()=>({status:"planned",plan_id:"p1",steps:[
   {tool:"quolab.app.create_draft",arguments:{name:"Test"},purpose:"create draft",verification:"read it back"},
   {tool:"quolab.app.get_draft",arguments:{app_id:"draft-1"},purpose:"verify",verification:"read draft"}
  ]})};
 }});
 const plan=await good.requestPlan({goal:"create an app",availableTools:["quolab.app.create_draft","quolab.app.get_draft"]});
 assert.equal(plan.available,true);assert.equal(plan.steps.length,2);

 const unlisted=adapter.create({endpoint:"https://operator.example",fetch:async()=>({ok:true,json:async()=>({status:"planned",steps:[{tool:"quolab.app.publish",arguments:{}}]})})});
 assert.equal((await unlisted.requestPlan({goal:"no publish",availableTools:["quolab.app.create_draft"]})).mode,"direct");

 let executions=[];
 const run=await good.run({goal:"create and verify",availableTools:["quolab.app.create_draft","quolab.app.get_draft"]},
  async()=>{throw new Error("direct fallback must not run after execution starts");},
  async(tool,args)=>{executions.push(tool);return{ok:true,data:args};},
  async(tool,args)=>!!args&&typeof args==="object");
 assert.equal(run.mode,"operator");assert.equal(run.completed,true);assert.equal(run.replayed,false);
 assert.deepEqual(executions,["quolab.app.create_draft","quolab.app.get_draft"]);

 let partialCalls=0,directAfterPartial=0;
 const partial=await good.run({goal:"partial",availableTools:["quolab.app.create_draft","quolab.app.get_draft"]},
  async()=>{directAfterPartial++;return{ok:true};},
  async()=>{partialCalls++;return{ok:partialCalls===1};},
  async()=>true);
 assert.equal(partial.completed,false);assert.equal(partial.partial,true);
 assert.equal(partial.receipts.length,2);assert.equal(directAfterPartial,0);

 let invalidFallback=0;
 const rejected=await good.run({goal:"reject",availableTools:["quolab.app.create_draft","quolab.app.get_draft"]},
  async()=>{invalidFallback++;return{ok:true};},
  async()=>({ok:true}),async()=>false);
 assert.equal(rejected.mode,"direct");assert.equal(invalidFallback,1);
 console.log("Operator adapter plan validation, sequential execution, fallback and no-replay tests passed.");
})().catch(error=>{console.error(error);process.exitCode=1;});
