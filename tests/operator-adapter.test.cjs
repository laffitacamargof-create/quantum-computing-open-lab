const assert=require("node:assert/strict");
const adapter=require("../integrations/operator/operator-adapter.js");
(async()=>{
 const direct=adapter.create({fetch:async()=>{throw new Error("must not be called");}});
 const fallback=await direct.run({goal:"create notebook"},async()=>({ok:true,source:"large_model_direct"}));
 assert.equal(fallback.mode,"direct");assert.equal(fallback.result.source,"large_model_direct");
 const good=adapter.create({endpoint:"https://operator.example",apiKey:"test",fetch:async(url,options)=>{
  assert.equal(url,"https://operator.example/v1/operate");assert.equal(options.method,"POST");
  return {ok:true,json:async()=>({status:"planned",plan_id:"p1",steps:[{tool:"quolab.app.create_draft",arguments:{name:"Test"},purpose:"create draft",verification:"read it back"}]})};
 }});
 const plan=await good.requestPlan({goal:"create an app",availableTools:["quolab.app.create_draft"]});
 assert.equal(plan.available,true);assert.equal(plan.steps.length,1);
 const broken=adapter.create({endpoint:"https://operator.example",fetch:async()=>({ok:true,json:async()=>({status:"planned",steps:[{tool:"../../delete",arguments:{}}]})})});
 assert.equal((await broken.requestPlan({goal:"bad"})).mode,"direct");
 const unlisted=adapter.create({endpoint:"https://operator.example",fetch:async()=>({ok:true,json:async()=>({status:"planned",steps:[{tool:"quolab.app.publish",arguments:{}}]})})});
 assert.equal((await unlisted.requestPlan({goal:"no publish",availableTools:["quolab.app.create_draft"]})).mode,"direct");
 console.log("Optional operator adapter fallback and validation tests passed.");
})().catch(error=>{console.error(error);process.exitCode=1;});
