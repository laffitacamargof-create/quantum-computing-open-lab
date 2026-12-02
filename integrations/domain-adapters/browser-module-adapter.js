(function (root) {
  "use strict";
  const MODULES = new Set(["projects","architect","architect-pro","circuit-researcher","quantum-puzzle","quantum-app-studio","nexus-connectors","help"]);
  const SAFE_OPERATIONS = {
    architect: new Set(["set_code","run","noise"]),
    "architect-pro": new Set(["add_cell","set_code","set_markdown","run","noise"]),
    "circuit-researcher": new Set(["load_circuit","import_code","set_step","play","pause","get_state"]),
    "quantum-puzzle": new Set(["ui_action"]),
    "quantum-app-studio": new Set(["ui_action"]),
    projects: new Set(["ui_action"]),
    "nexus-connectors": new Set(["ui_action"]),
    help: new Set(["ui_action"])
  };
  const MAX_CODE = 20000, MAX_MARKDOWN = 12000;
  function create(host) {
    if (!host || typeof host.getFrame !== "function" || typeof host.inspect !== "function") {
      throw new TypeError("browser module adapter requires getFrame and inspect host functions");
    }
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function sendAcknowledged(module, message, timeoutMs) {
      const frame = host.getFrame(module);
      if (!frame || !frame.contentWindow || !frame.contentDocument) return {ok:false,delivered:false,message:"Module frame is not loaded."};
      const requestId = message.requestId || "qnexus-domain-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,10);
      const payload = Object.assign({}, message, {requestId});
      const started = Date.now(), limit = Math.min(Math.max(Number(timeoutMs)||30000,1000),600000);
      let received = false, settled = false, attempts = 0, nextSend = 0, nextStatus = 0, backoff = 400;
      return await new Promise(resolve => {
        const cleanup = () => { clearInterval(pulse); root.removeEventListener("message", onMessage); };
        const finish = result => { if(settled)return; settled=true; cleanup(); resolve(Object.assign({requestId,received},result)); };
        const send = data => { try { frame.contentWindow.postMessage(data, root.location.origin); return true; } catch (_) { return false; } };
        const onMessage = event => {
          if(event.source !== frame.contentWindow || event.origin !== root.location.origin) return;
          const data = event.data || {};
          if(data.requestId !== requestId) return;
          if(data.type === "OPENQ_AI_ACTION_RECEIVED") { received=true; return; }
          if(data.type === "OPENQ_AI_ACTION_ACK") {
            received=true;
            finish({ok:data.ok===true,delivered:true,acknowledged:true,message:String(data.message||""),output:String(data.output||"").slice(0,3000),evidence:data});
          } else if(data.type === "OPENQ_AI_ACTION_STATUS" && data.received) {
            received=true;
            if(data.completed && data.result) {
              const result=data.result;
              finish({ok:result.ok===true,delivered:true,acknowledged:true,message:String(result.message||""),output:String(result.output||"").slice(0,3000),evidence:result});
            }
          }
        };
        root.addEventListener("message",onMessage);
        const pulse=setInterval(()=>{
          const now=Date.now();
          if(now-started>limit){finish({ok:false,delivered:received,acknowledged:false,message:received?"Module received the request but did not return a terminal result before timeout.":"Module did not acknowledge request delivery before timeout."});return;}
          if(!received && now>=nextSend){
            if(attempts>=12){finish({ok:false,delivered:false,acknowledged:false,message:"Delivery retry limit reached; no operation is reported as completed."});return;}
            send(payload); attempts++; nextSend=now+backoff; backoff=Math.min(Math.round(backoff*1.5),3000);
          } else if(received && now>=nextStatus) { send({type:"OPENQ_AI_ACTION_STATUS",requestId}); nextStatus=now+1000; }
        },150);
        send(payload); attempts=1; nextSend=Date.now()+backoff;
      });
    }
    function validate(module, operation, args) {
      if(!MODULES.has(module) || !SAFE_OPERATIONS[module]?.has(operation)) throw new Error("operation_not_supported_for_module");
      const a=args||{};
      if(operation==="set_code" && (typeof a.code!=="string" || !a.code.length || a.code.length>MAX_CODE || (module==="architect-pro" && (!Number.isInteger(a.cellIndex)||a.cellIndex<0)))) throw new Error("invalid_code_or_cell_index");
      if(operation==="set_markdown" && (typeof a.markdown!=="string" || a.markdown.length>MAX_MARKDOWN || !Number.isInteger(a.cellIndex)||a.cellIndex<0)) throw new Error("invalid_markdown");
      if(operation==="add_cell" && (!["circuit","markdown"].includes(a.cellType) || (a.content!==undefined && (typeof a.content!=="string" || a.content.length>MAX_MARKDOWN)) || (a.afterIndex!==undefined && (!Number.isInteger(a.afterIndex)||a.afterIndex < -1 || a.afterIndex>99)))) throw new Error("invalid_cell");
      if((operation==="run"||operation==="noise") && module==="architect-pro" && (!Number.isInteger(a.cellIndex)||a.cellIndex<0)) throw new Error("invalid_cell_index");
      if(operation==="noise" && a.shots!==undefined && (!Number.isInteger(a.shots)||a.shots<1||a.shots>2048)) throw new Error("invalid_shots");
      if(operation==="noise" && a.engine!==undefined && !["qcol-browser","mqt-yaqs","qiskit-aer","both","all"].includes(a.engine)) throw new Error("invalid_noise_engine");
      if(operation==="noise" && a.noise!==undefined && (!a.noise || a.noise.schema_version!=="1.0" || !Array.isArray(a.noise.channels) || JSON.stringify(a.noise).length>=5000)) throw new Error("invalid_noise_model");
      if(module==="circuit-researcher" && operation==="load_circuit") {
        const c=a.circuit;
        if(!c||typeof c!=="object"||Array.isArray(c)||!Number.isInteger(c.n)||c.n<1||c.n>8||!Array.isArray(c.gates)||c.gates.length>150||JSON.stringify(c).length>30000) throw new Error("invalid_research_circuit");
        if(a.sourceModule!==undefined && !["architect","architect-pro"].includes(a.sourceModule)) throw new Error("invalid_research_source_module");
        if(a.sourceCellId!==undefined && (typeof a.sourceCellId!=="string"||a.sourceCellId.length>80)) throw new Error("invalid_research_source_cell");
      }
      if(module==="circuit-researcher" && operation==="import_code") {
        if(typeof a.sourceCode!=="string"||!a.sourceCode.trim()||a.sourceCode.length>50000) throw new Error("invalid_research_source_code");
        if(a.sourceModule!==undefined && !["architect","architect-pro"].includes(a.sourceModule)) throw new Error("invalid_research_source_module");
        if(a.sourceCellId!==undefined && (typeof a.sourceCellId!=="string"||a.sourceCellId.length>80)) throw new Error("invalid_research_source_cell");
      }
      if(module==="circuit-researcher" && operation==="set_step" && (!Number.isInteger(a.step)||a.step<0||a.step>1000)) throw new Error("invalid_research_step");
      if(operation==="ui_action") {
        if(!["click","fill","type","select","scroll","hover","key","drag"].includes(a.operation)) throw new Error("invalid_ui_operation");
        if(typeof a.selector!=="string" || a.selector.length>180) throw new Error("invalid_selector");
      }
    }
    async function execute(input) {
      const req=input||{}, module=String(req.module||""), operation=String(req.operation||""), args=req.arguments||{};
      validate(module,operation,args);
      if(operation==="ui_action") {
        if(typeof host.executeUIAction!=="function") return {ok:false,message:"UI action host is unavailable."};
        return host.executeUIAction(Object.assign({screen:module},args));
      }
      if(module==="circuit-researcher") return sendAcknowledged(module,{type:"QUOLAB_RESEARCH_AGENT_ACTION",operation,...(operation==="load_circuit"?{circuit:args.circuit,sourceModule:args.sourceModule,sourceCellId:args.sourceCellId}:{}),...(operation==="import_code"?{sourceCode:args.sourceCode,sourceModule:args.sourceModule,sourceCellId:args.sourceCellId}:{}),...(operation==="set_step"?{step:args.step}:{})},operation==="play"?30000:60000);
      const typeMap={set_code:"OPENQ_AI_SET_CODE",set_markdown:"OPENQ_AI_SET_MARKDOWN",add_cell:"OPENQ_AI_ADD_CELL",run:"OPENQ_AI_RUN",noise:"OPENQ_AI_NOISE"};
      const message={type:typeMap[operation]};
      if(operation==="set_code") Object.assign(message,{code:args.code,cellIndex:module==="architect"?undefined:args.cellIndex});
      if(operation==="set_markdown") Object.assign(message,{markdown:args.markdown,cellIndex:args.cellIndex});
      if(operation==="add_cell") Object.assign(message,{cellType:args.cellType,content:args.content,afterIndex:args.afterIndex});
      if(operation==="run"||operation==="noise") Object.assign(message,{cellIndex:module==="architect"?undefined:args.cellIndex});
      if(operation==="noise") Object.assign(message,{noise:args.noise,engine:args.engine,shots:args.shots});
      return sendAcknowledged(module,message,operation==="run"||operation==="noise"?600000:30000);
    }
    async function inspect(module) {
      if(module && !MODULES.has(module)) throw new Error("unknown_module");
      const snapshot=await host.inspect();
      return module ? (snapshot.tools||[]).find(x=>x.id===module)||{id:module,loaded:false} : snapshot;
    }
    async function executeSequence(steps) {
      if(!Array.isArray(steps)||!steps.length||steps.length>3) throw new Error("sequence_must_contain_1_to_3_steps");
      const receipts=[];
      for(let i=0;i<steps.length;i++){
        try {
          const result=await execute(steps[i]);
          receipts.push({index:i,module:steps[i].module,operation:steps[i].operation,status:result&&result.ok?"completed":"failed",result});
          if(!result||result.ok!==true) break;
        } catch(error) {
          receipts.push({index:i,module:steps[i].module,operation:steps[i].operation,status:"rejected",error:String(error&&error.message||error)});
          break;
        }
      }
      return {completed:receipts.length===steps.length&&receipts.every(x=>x.status==="completed"),partial:receipts.some(x=>x.status==="completed")&&!receipts.every(x=>x.status==="completed"),receipts};
    }
    return Object.freeze({version:"1.1.0",modules:Array.from(MODULES),inspect,execute,executeSequence});
  }
  const api=Object.freeze({create,version:"1.0.0"});
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
  else root.QuOLabNexusDomainAdapter=api;
})(typeof globalThis!=="undefined"?globalThis:this);
