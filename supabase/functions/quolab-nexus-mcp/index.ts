import { createClient } from "npm:@supabase/supabase-js@2";
import { OPERATOR_PROTOCOL_VERSION, buildOperatorExecution, redactOperatorContext, redactOperatorText, validateOperatorPlan, validateOperatorRequest } from "../_shared/qnexusai-operator-contract.ts";

const ALLOWED_ORIGINS = new Set(["https://laffitacamargof-create.github.io","https://quantum-computing-open-lab.vercel.app","http://localhost:4173","http://localhost:5173","http://127.0.0.1:4173","http://127.0.0.1:5173"]);
const PROTOCOL_VERSION = "2026-07-28";
const SUPPORTED_PROTOCOLS = [PROTOCOL_VERSION,"2025-11-25","2025-06-18","2025-03-26"];
const MAX_BODY = 1_100_000;
const OAUTH_ISSUER_SUFFIX = "/auth/v1";
const buckets = new Map<string,{start:number;count:number}>();
const catalog = [
 {id:"architect",name:"Quantum Open Lab",capabilities:["visual circuit construction","Qiskit source editing and synchronization","circuit compilation and execution","measurement and noise experiments","Bloch sphere visualization"],native_browser:{operations:["set_code","run","noise"],transport:"existing acknowledged OPENQ_AI protocol"},remote_mcp:{operations:["quolab.quantum.circuit.create","quolab.quantum.circuit.get","quolab.quantum.circuit.update","quolab.quantum.circuit.run"],status:"authenticated_workspace_artifacts_and_remote_runtime"},limit:"20 qubits and 150 gates in current QNexusAi catalog"},
 {id:"architect-pro",name:"Quantum Notebook",capabilities:["visual circuit cells with hidden Qiskit source","Markdown and LaTeX exposition","cell ordering and execution","results, persistence, import and export"],native_browser:{operations:["add_cell","set_code","set_markdown","run","noise"],transport:"existing acknowledged OPENQ_AI protocol"},remote_mcp:{operations:["quolab.quantum.notebook.create","quolab.quantum.notebook.get","quolab.quantum.notebook.update","quolab.quantum.notebook.execute_cell"],status:"authenticated_workspace_artifacts_and_remote_runtime"}},
 {id:"circuit-researcher",name:"Quantum Circuit Researcher",capabilities:["ideal noiseless state evolution","step-by-step circuit inspection","state vectors and probabilities","reduced density matrices","Bloch vectors and entanglement diagnostics"],native_browser:{operations:["load_circuit","import_code","set_step","play","pause","get_state"],transport:"same-origin acknowledged browser-module adapter"},remote_mcp:{operations:["quolab.circuit_researcher.prepare","quolab.circuit_researcher.import_code"],status:"returns validated circuit or restricted-framework-import deep links; Founder CPU local-only; 8-qubit limit"}},
 {id:"quantum-app-studio",name:"Quantum App Studio",capabilities:["Python and HTML application editing","backend configuration","preview and test execution","private app drafts"],native_browser:{operations:["guarded visible UI actions"],transport:"same-origin nested Studio frame"},remote_mcp:{operations:["quolab.app.create_draft","quolab.app.get_draft","quolab.app.update_draft","quolab.app.get_open_url","quolab.app.test_draft"],status:"private_drafts_and_sandboxed_python_tests"}},
 {id:"quantum-puzzle",name:"Quantum Puzzle",capabilities:["published app discovery","app execution","community catalogue","submission review"],native_browser:{operations:["guarded visible UI actions"],transport:"existing QNexusAi UI connector"},remote_mcp:{operations:["quolab.puzzle.list_published_apps","quolab.puzzle.get_published_app","quolab.puzzle.run_published_app"],status:"public_catalog_and_sandboxed_execution"}},
 {id:"nexus-connectors",name:"Nexus Connectors",capabilities:["AI model APIs","external APIs and hardware","local connectors","resource assignment and routing"],native_browser:{operations:["guarded visible UI actions"],transport:"existing QNexusAi UI connector"},remote_mcp:{operations:["quolab.connectors.list","quolab.connectors.test_ai","quolab.connectors.propose_assignment","quolab.connectors.proposals.list","quolab.resources.status"],status:"metadata_and_proposals_only"}},
 {id:"projects",name:"Projects",capabilities:["learning resources","notebooks and project materials","search and filtering"],native_browser:{operations:["guarded visible UI actions"],transport:"existing QNexusAi UI connector"},remote_mcp:{operations:["quolab.projects.search_resources"],status:"public_resource_search_only"}},
 {id:"runtime",name:"QuOLab Quantum Runtime",capabilities:["authenticated remote Python execution","Qiskit circuit simulation","isolated scientific Python stack","execution status and health"],native_browser:{operations:[],transport:"remote runtime API"},remote_mcp:{operations:["quolab.runtime.status","quolab.runtime.execute_python"],status:"default_host_configured_runtime_must_pass_security_health_check"}}
];
const toolDefs = [
 {name:"quolab.ecosystem.describe",description:"Explain the QuOLab two-model operating design and available modules.",inputSchema:{type:"object",properties:{}}},
 {name:"quolab.runtime.status",description:"Check whether the authenticated QuOLab remote Python/Qiskit runtime is configured and healthy. Reports sandbox readiness and installed libraries.",inputSchema:{type:"object",properties:{}}},
 {name:"quolab.runtime.execute_python",description:"Execute Python/Qiskit code in QuOLab's isolated remote runtime as the authenticated Supabase user. Code is size-limited and sandboxed; requires the configured runtime host to pass its authenticated sandbox health check.",inputSchema:{type:"object",properties:{code:{type:"string",minLength:1,maxLength:20000},request_id:{type:"string",maxLength:80}},required:["code"],additionalProperties:false}},
 {name:"quolab.circuit_researcher.import_code",description:"Create a safe local-import session URL for the Quantum Circuit Researcher from pasted Qiskit, Cirq, PennyLane or Amazon Braket source. The page uses its restricted parser on Founder CPU; it never evals or remotely executes the source.",inputSchema:{type:"object",properties:{source_code:{type:"string",minLength:1,maxLength:50000},agent:{type:"string",maxLength:80}},required:["source_code"],additionalProperties:false}},
 {name:"quolab.circuit_researcher.prepare",description:"Validate a normalized circuit payload for Quantum Circuit Researcher and return a direct researcher URL. The researcher performs ideal, noiseless state evolution and is limited to 8 qubits. This prepares a visualization; it does not run a QPU job.",inputSchema:{type:"object",properties:{circuit:{type:"object",properties:{title:{type:"string",maxLength:160},n:{type:"integer",minimum:1,maximum:8},init:{type:"array",maxItems:8,items:{type:"string",maxLength:4}},gates:{type:"array",minItems:0,maxItems:150,items:{type:"object",properties:{g:{type:"string",minLength:1,maxLength:12},c:{type:"array",maxItems:8,items:{type:"integer",minimum:0,maximum:7}},t:{type:"array",minItems:1,maxItems:8,items:{type:"integer",minimum:0,maximum:7}},p:{type:"array",maxItems:3,items:{type:"number"}}},required:["g"],additionalProperties:false}}},required:["n","gates"],additionalProperties:false},agent:{type:"string",maxLength:80}},required:["circuit"],additionalProperties:false}},
 {name:"quolab.operator.status",description:"Read the optional operator service status without exposing service or model credentials.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
 {name:"quolab.operator.execute",description:"Internal compatibility entry point for the shared operator. General external MCP clients use the goal-oriented QuOLab Nexus task tools instead.",inputSchema:{type:"object",properties:{goal:{type:"string",minLength:1,maxLength:12000},request_id:{type:"string",minLength:8,maxLength:128},context:{type:"object"},agent:{type:"string",maxLength:80}},required:["goal"],additionalProperties:false}},
 {name:"quolab.nexus.capabilities",description:"Discover high-level QuOLab Nexus capabilities available under this authenticated account. Does not expose internal tool names or schemas.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
 {name:"quolab.nexus.task.submit",description:"Submit a natural-language objective to the shared QuOLab operator. The gateway selects authorized internal capabilities; callers must not provide tool names, schemas, user IDs or execution plans.",inputSchema:{type:"object",properties:{goal:{type:"string",minLength:1,maxLength:12000},request_id:{type:"string",minLength:8,maxLength:128,pattern:"^[A-Za-z0-9._:-]{8,128}$"},correlation_id:{type:"string",minLength:8,maxLength:128,pattern:"^[A-Za-z0-9._:-]{8,128}$"},parent_task_id:{type:"string",format:"uuid"},desired_format:{type:"string",maxLength:80},context:{type:"object"}},required:["goal"],additionalProperties:false}},
 {name:"quolab.nexus.task.get",description:"Retrieve an owned task status, progress, result, execution evidence and collaboration history.",inputSchema:{type:"object",properties:{task_id:{type:"string",format:"uuid"}},required:["task_id"],additionalProperties:false}},
 {name:"quolab.nexus.task.message",description:"Attach analysis, review, correction proposals or context to an owned task. Messages are attributed to the authenticated MCP participant and do not execute by themselves.",inputSchema:{type:"object",properties:{task_id:{type:"string",format:"uuid"},message_type:{type:"string",enum:["analysis","review","correction","context","follow_up"]},content:{type:"string",minLength:1,maxLength:12000},correlation_id:{type:"string",minLength:8,maxLength:128,pattern:"^[A-Za-z0-9._:-]{8,128}$"}},required:["task_id","message_type","content"],additionalProperties:false}},
 {name:"quolab.nexus.task.cancel",description:"Request cancellation of an owned task. The operator checks cancellation between execution steps.",inputSchema:{type:"object",properties:{task_id:{type:"string",format:"uuid"}},required:["task_id"],additionalProperties:false}},
 {name:"quolab.operator.job.get",description:"Read the status, persisted results and step history of an operator job owned by the authenticated user and current OAuth client.",inputSchema:{type:"object",properties:{job_id:{type:"string",format:"uuid"}},required:["job_id"],additionalProperties:false}},
 {name:"quolab.operator.job.cancel",description:"Request cancellation of a queued or running operator job owned by the authenticated user. A running tool call may finish before cancellation is observed.",inputSchema:{type:"object",properties:{job_id:{type:"string",format:"uuid"}},required:["job_id"],additionalProperties:false}},
 {name:"quolab.quantum.circuit.create",description:"Create a saved Open Lab circuit artifact in an owned workspace. Stores Qiskit source; it does not modify a browser tab.",inputSchema:{type:"object",properties:{workspace_id:{type:"string",format:"uuid"},title:{type:"string",minLength:1,maxLength:200},qiskit_code:{type:"string",minLength:1,maxLength:20000},description:{type:"string",maxLength:2000},agent:{type:"string",maxLength:80}},required:["workspace_id","title","qiskit_code"],additionalProperties:false}},
 {name:"quolab.quantum.circuit.get",description:"Read an owned or explicitly shared saved Open Lab circuit artifact.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.quantum.circuit.update",description:"Update saved Qiskit source or title for a circuit artifact. Optional expected_version provides optimistic concurrency.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},title:{type:"string",maxLength:200},qiskit_code:{type:"string",maxLength:20000},expected_version:{type:"integer",minimum:1},agent:{type:"string",maxLength:80}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.quantum.circuit.run",description:"Execute the saved circuit's Qiskit source in the isolated authenticated QuOLab runtime. Returns execution evidence; does not publish the circuit.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},request_id:{type:"string",maxLength:80}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.quantum.notebook.create",description:"Create a saved Quantum Notebook artifact with ordered code and Markdown cells in an owned workspace.",inputSchema:{type:"object",properties:{workspace_id:{type:"string",format:"uuid"},title:{type:"string",minLength:1,maxLength:200},cells:{type:"array",minItems:1,maxItems:100,items:{type:"object",properties:{id:{type:"string",minLength:1,maxLength:80},kind:{type:"string",enum:["code","markdown"]},source:{type:"string",maxLength:20000}},required:["id","kind","source"],additionalProperties:false}},agent:{type:"string",maxLength:80}},required:["workspace_id","title","cells"],additionalProperties:false}},
 {name:"quolab.quantum.notebook.get",description:"Read a saved Quantum Notebook artifact, including ordered cells and saved execution outputs.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.quantum.notebook.update",description:"Update notebook title or ordered cells. Optional expected_version prevents overwriting a newer notebook revision.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},title:{type:"string",maxLength:200},cells:{type:"array",minItems:1,maxItems:100,items:{type:"object",properties:{id:{type:"string",minLength:1,maxLength:80},kind:{type:"string",enum:["code","markdown"]},source:{type:"string",maxLength:20000}},required:["id","kind","source"],additionalProperties:false}},expected_version:{type:"integer",minimum:1},agent:{type:"string",maxLength:80}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.quantum.notebook.execute_cell",description:"Execute one code cell from a saved notebook in the isolated QuOLab runtime and persist its output if the notebook version has not changed.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},cell_id:{type:"string",minLength:1,maxLength:80},request_id:{type:"string",maxLength:80},agent:{type:"string",maxLength:80}},required:["artifact_id","cell_id"],additionalProperties:false}},
 {name:"quolab.resources.list",description:"List QuOLab modules and their documented capabilities. Read-only.",inputSchema:{type:"object",properties:{}}},
 {name:"quolab.connectors.list",description:"List the authenticated user’s AI, CPU, QPU, storage and external API connectors without exposing credentials or secret references.",inputSchema:{type:"object",properties:{service_kind:{type:"string",enum:["ai","cpu","qpu","storage","external"]}},additionalProperties:false}},
 {name:"quolab.connectors.test_ai",description:"Test an owned AI connector against its provider non-billable models endpoint. The credential is retrieved from Supabase Vault on the server and is never returned to the model.",inputSchema:{type:"object",properties:{connector_id:{type:"string",format:"uuid"}},required:["connector_id"],additionalProperties:false}},
 {name:"quolab.resources.status",description:"Summarize configured connector resources. Configured does not mean the remote service passed a live health test.",inputSchema:{type:"object",properties:{}}},
 {name:"quolab.connectors.proposals.list",description:"List staged connector assignment proposals. Does not change live routing.",inputSchema:{type:"object",properties:{status:{type:"string",enum:["proposed","approved","rejected","cancelled"]}},additionalProperties:false}},
 {name:"quolab.connectors.propose_assignment",description:"Stage a connector assignment proposal. This does not apply or change active routing.",inputSchema:{type:"object",properties:{connector_id:{type:"string",format:"uuid"},module_id:{type:"string",enum:["architect","architect-pro","quantum-app-studio","quantum-puzzle","projects","nexus-connectors"]},resource_kind:{type:"string",enum:["ai","cpu","qpu","storage","external"]},reason:{type:"string",maxLength:2000},agent:{type:"string",maxLength:80}},required:["connector_id","module_id","resource_kind"],additionalProperties:false}},
 {name:"quolab.puzzle.list_pending_submissions",description:"List pending Quantum App submissions for first-party QuOLab administrators. External OAuth clients cannot review or publish.",inputSchema:{type:"object",properties:{limit:{type:"integer",minimum:1,maximum:100}},additionalProperties:false}},
 {name:"quolab.puzzle.get_pending_submission",description:"Read the full source of one pending Puzzle submission for first-party active QuOLab administrators to review.",inputSchema:{type:"object",properties:{app_id:{type:"string",minLength:1,maxLength:160}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.puzzle.review_submission",description:"Approve or reject a pending app submission. First-party active admin session only. Approval publishes a new version to the public Puzzle catalogue; agents cannot self-approve.",inputSchema:{type:"object",properties:{app_id:{type:"string",minLength:1,maxLength:160},decision:{type:"string",enum:["approve","reject"]},reason:{type:"string",maxLength:2000}},required:["app_id","decision"],additionalProperties:false}},
 {name:"quolab.puzzle.list_published_apps",description:"Search the public Quantum Puzzle catalogue. Returns metadata only.",inputSchema:{type:"object",properties:{query:{type:"string",maxLength:120},limit:{type:"integer",minimum:1,maximum:50}},additionalProperties:false}},
 {name:"quolab.puzzle.get_published_app",description:"Read a published public Quantum Puzzle app, including its code for inspection. Does not execute or modify it.",inputSchema:{type:"object",properties:{app_id:{type:"string",maxLength:160}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.puzzle.run_published_app",description:"Run the Python source of a public published Puzzle app in the isolated QuOLab runtime. Does not modify or republish the app.",inputSchema:{type:"object",properties:{app_id:{type:"string",maxLength:160},request_id:{type:"string",maxLength:80}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.projects.search_resources",description:"Search public Projects resources such as notebooks, PDFs and videos.",inputSchema:{type:"object",properties:{query:{type:"string",maxLength:120},kind:{type:"string",enum:["nb","pdf","video"]},limit:{type:"integer",minimum:1,maximum:50}},additionalProperties:false}},
 {name:"quolab.agent.activity.list",description:"Read the authenticated user’s recent QNexusAi and external-agent activity records.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},limit:{type:"integer",minimum:1,maximum:100}},additionalProperties:false}},
 {name:"quolab.workspace.create",description:"Create a private shared workspace for artifacts produced by QNexusAi or external AI agents.",inputSchema:{type:"object",properties:{name:{type:"string",minLength:1,maxLength:160},description:{type:"string",maxLength:4000}},required:["name"],additionalProperties:false}},
 {name:"quolab.workspace.list",description:"List the authenticated user’s workspaces.",inputSchema:{type:"object",properties:{}}},
 {name:"quolab.workspace.artifacts.list",description:"List artifacts in a workspace that the user is allowed to read.",inputSchema:{type:"object",properties:{workspace_id:{type:"string",format:"uuid"},limit:{type:"integer",minimum:1,maximum:100}},required:["workspace_id"],additionalProperties:false}},
 {name:"quolab.workspace.artifact.create",description:"Save a versioned app, notebook, circuit, algorithm, project or execution report as a shared workspace artifact.",inputSchema:{type:"object",properties:{workspace_id:{type:"string",format:"uuid"},artifact_type:{type:"string",enum:["quantum_app","quantum_notebook","quantum_circuit","algorithm","project","file","execution_report"]},module_id:{type:"string",enum:["architect","architect-pro","quantum-app-studio","quantum-puzzle","projects","nexus-connectors","runtime"]},title:{type:"string",minLength:1,maxLength:200},payload:{type:"object"},storage_path:{type:"string",maxLength:500},agent:{type:"string",maxLength:80}},required:["workspace_id","artifact_type","module_id","title"],additionalProperties:false}},
 {name:"quolab.workspace.artifact.get",description:"Read a workspace artifact owned by or explicitly shared with the authenticated user.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.workspace.artifact.update",description:"Update a workspace artifact when the user owns it or has explicit write permission.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},title:{type:"string",maxLength:200},payload:{type:"object"},storage_path:{type:"string",maxLength:500},agent:{type:"string",maxLength:80}},required:["artifact_id"],additionalProperties:false}},
 {name:"quolab.workspace.share.propose",description:"Propose read, write or execute access to an artifact. Access is not granted until the recipient approves in QuOLab.",inputSchema:{type:"object",properties:{artifact_id:{type:"string",format:"uuid"},grantee_user_id:{type:"string",format:"uuid"},permissions:{type:"array",items:{type:"string",enum:["read","write","execute"]},minItems:1,maxItems:3},reason:{type:"string",maxLength:2000}},required:["artifact_id","grantee_user_id"],additionalProperties:false}},
 {name:"quolab.workspace.share.proposals.list",description:"List artifact share proposals involving the authenticated user.",inputSchema:{type:"object",properties:{status:{type:"string",enum:["proposed","approved","rejected","cancelled"]}},additionalProperties:false}},
 {name:"quolab.workspace.share.respond",description:"Approve or reject a share proposal as the recipient, or cancel a pending proposal as its owner. The database enforces who may perform each decision.",inputSchema:{type:"object",properties:{proposal_id:{type:"string",format:"uuid"},decision:{type:"string",enum:["approve","reject","cancel"]}},required:["proposal_id","decision"],additionalProperties:false}},
 {name:"quolab.app.create_draft",description:"Create a private, unpublished Quantum App Studio draft. This tool never publishes.",inputSchema:{type:"object",properties:{name:{type:"string",minLength:1,maxLength:160},description:{type:"string",maxLength:4000},python_code:{type:"string",maxLength:500000},html_code:{type:"string",maxLength:500000},server_url:{type:"string",maxLength:2000},nexus_slot:{type:"string",enum:["cpu","qpu","storage"]},nexus_connector_id:{type:"string",maxLength:160},manifest:{type:"object"},agent:{type:"string",maxLength:80}},required:["name"],additionalProperties:false}},
 {name:"quolab.app.get_draft",description:"Read a private app draft owned by the authenticated user.",inputSchema:{type:"object",properties:{app_id:{type:"string",format:"uuid"}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.app.update_draft",description:"Update an owned private app draft. Does not publish or execute it.",inputSchema:{type:"object",properties:{app_id:{type:"string",format:"uuid"},expected_version:{type:"integer",minimum:1},name:{type:"string",maxLength:160},description:{type:"string",maxLength:4000},python_code:{type:"string",maxLength:500000},html_code:{type:"string",maxLength:500000},server_url:{type:"string",maxLength:2000},nexus_slot:{type:"string",enum:["cpu","qpu","storage"]},nexus_connector_id:{type:"string",maxLength:160},manifest:{type:"object"},agent:{type:"string",maxLength:80}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.app.submit_draft",description:"Submit an owned, successfully tested private App Studio draft to the Quantum Puzzle review queue. Submission never publishes automatically.",inputSchema:{type:"object",properties:{app_id:{type:"string",format:"uuid"},agent:{type:"string",maxLength:80}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.app.get_submission",description:"Read the review status of an app submission created by the authenticated user.",inputSchema:{type:"object",properties:{app_id:{type:"string",format:"uuid"}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.app.get_open_url",description:"Get the direct Quantum App Studio URL for an owned private draft.",inputSchema:{type:"object",properties:{app_id:{type:"string",format:"uuid"}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.app.test_draft",description:"Execute the Python source of an owned private App Studio draft in the isolated runtime. Does not publish or modify the draft.",inputSchema:{type:"object",properties:{app_id:{type:"string",format:"uuid"},request_id:{type:"string",maxLength:80}},required:["app_id"],additionalProperties:false}},
 {name:"quolab.oauth.clients.list",description:"List external OAuth clients authorized for this QuOLab account and their active capability grants. First-party session only.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
 {name:"quolab.oauth.clients.set_permissions",description:"Change an external OAuth client's QuOLab capabilities. This operation is available only from the first-party QuOLab session, never from an external OAuth client token.",inputSchema:{type:"object",properties:{client_id:{type:"string",minLength:1,maxLength:128},client_name:{type:"string",maxLength:160},redirect_uri:{type:"string",maxLength:500},permissions:{type:"array",items:{type:"string",enum:["read","write","execute","connectors","share","operator"]},minItems:1,maxItems:6}},required:["client_id","permissions"],additionalProperties:false}},
 {name:"quolab.oauth.clients.revoke",description:"Revoke all QuOLab MCP capabilities for an external OAuth client. First-party session only.",inputSchema:{type:"object",properties:{client_id:{type:"string",minLength:1,maxLength:128}},required:["client_id"],additionalProperties:false}}
];
const FULL_CLIENT_PERMISSIONS = new Set(["read","write","execute","connectors","share","operator","oauth_admin"]);
const MODULE_PERMISSION:Record<string,string>={architect:"read","architect-pro":"read","circuit-researcher":"read","quantum-app-studio":"read","quantum-puzzle":"read","nexus-connectors":"connectors",projects:"read",runtime:"execute"};
function externalCatalog(permissions:Set<string>){
 return catalog.filter((module:any)=>permissions.has(MODULE_PERMISSION[module.id]||"read"))
  .map((module:any)=>({id:module.id,name:module.name,capabilities:module.capabilities}));
}
function permissionForTool(name:string):string{
 if(name==="quolab.nexus.capabilities")return "read";
 if(name.startsWith("quolab.nexus.task."))return "operator";
 if(name.startsWith("quolab.oauth.clients."))return "oauth_admin";
 if(name.startsWith("quolab.operator."))return "operator";
 if(name.startsWith("quolab.connectors.")||name==="quolab.resources.status")return "connectors";
 if(name.startsWith("quolab.workspace.share."))return "share";
 if(name==="quolab.runtime.execute_python"||name.endsWith(".run")||name.endsWith(".execute_cell")||name.endsWith(".test_draft"))return "execute";
 if(name.startsWith("quolab.quantum."))return name.endsWith(".get")?"read":name.endsWith(".create")||name.endsWith(".update")?"write":"execute";
 if(name==="quolab.puzzle.review_submission")return "write";
 if(name.startsWith("quolab.puzzle."))return name.includes("run_")?"execute":"read";
 if(name.startsWith("quolab.app."))return name.includes("test_draft")?"execute":name.includes("get_")?"read":"write";
 if(name==="quolab.workspace.create"||name==="quolab.workspace.artifact.create"||name==="quolab.workspace.artifact.update")return "write";
 return "read";
}
function canUseTool(name:string,permissions:Set<string>,clientId:string|null):boolean{
 if(name.startsWith("quolab.oauth.clients."))return clientId===null;
 return permissions.has(permissionForTool(name));
}
function env(k:string){return Deno.env.get(k)?.trim()||"";}
async function sha256Hex(value:string):Promise<string>{
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
function safeOperatorStorage(value:unknown):unknown{
 const serialized=JSON.stringify(value,(key,item)=>/secret|token|password|api.?key|private.?key|signing.?key|credential|authorization|cookie|session/i.test(key)?"[REDACTED]":typeof item==="string"?redactOperatorText(item):item);
 if(serialized.length>64000)return {truncated:true,preview:serialized.slice(0,60000)};
 return JSON.parse(serialized);
}
function containsSensitiveOperatorData(value:unknown):boolean{
 if(typeof value==="string")return redactOperatorText(value)!==value;
 if(Array.isArray(value))return value.some(containsSensitiveOperatorData);
 if(!value||typeof value!=="object")return false;
 for(const [key,item] of Object.entries(value as Record<string,unknown>)){
  if(/secret|token|password|api.?key|private.?key|signing.?key|credential|authorization|cookie|session/i.test(key)||containsSensitiveOperatorData(item))return true;
 }
 return false;
}
function sanitizeExternalTask(value:any):any{
 const hidden=new Set(["tool","tool_name","arguments","inputSchema","available_tools","user_id","oauth_client_id","request_payload","goal_hash","arguments_hash","lease_owner","lease_until"]);
 if(Array.isArray(value))return value.map(sanitizeExternalTask);
 if(!value||typeof value!=="object")return value;
 const out:Record<string,unknown>={};
 for(const [key,item] of Object.entries(value))if(!hidden.has(key))out[key]=sanitizeExternalTask(item);
 return out;
}
async function recordOperatorEvent(
 userId:string,clientId:string|null,jobId:string,participantType:"native_qnexusai"|"external_ai"|"operator"|"system",
 messageType:"analysis"|"review"|"correction"|"context"|"follow_up"|"progress"|"evidence",
 correlationId:string|null,content:unknown
){
 try{
  const elevated=adminDb();
  const {error}=await elevated.rpc("qnexus_operator_add_event",{
   p_job_id:jobId,p_user_id:userId,p_oauth_client_id:clientId||"native",
   p_participant_type:participantType,p_participant_id:participantType==="operator"?"shared-operator":await participantIdFor(clientId,clientId===null?"internal_qnexusai":"external_ai"),
   p_message_type:messageType,p_correlation_id:correlationId,p_content:safeOperatorStorage(content)
  });
  if(error)console.warn("operator_event_record_failed",error.code);
 }catch(e){console.warn("operator_event_record_failed",e instanceof Error?e.message:"event_unavailable");}
}
async function participantIdFor(clientId:string|null,callerType:"internal_qnexusai"|"external_ai"){
 if(callerType==="internal_qnexusai")return "first_party";
 return "external_ai:"+ (await sha256Hex(clientId||"unknown")).slice(0,16);
}
function safeCorrelationId(value:unknown):string|null{return typeof value==="string"&&/^[A-Za-z0-9._:-]{8,128}$/.test(value)&&redactOperatorText(value)===value?value:null;}
function trimTrailingSlashes(value:string){let result=value;while(result.endsWith("/"))result=result.slice(0,-1);return result;}
function safeEndpoint(raw:string){try{const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)return "";return u.origin+u.pathname;}catch(_){return "";}}

function reply(status:number,body:unknown,origin:string|null,extra:Record<string,string>={}) {
 const allowed=origin&&ALLOWED_ORIGINS.has(origin)?origin:"https://laffitacamargof-create.github.io";
 return new Response(body===null?null:JSON.stringify(body),{status,headers:{
  "Content-Type":"application/json; charset=utf-8",
  "Access-Control-Allow-Origin":allowed,
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, mcp-session-id, mcp-protocol-version, mcp-method, mcp-name",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Expose-Headers":"Mcp-Session-Id",
  "Cache-Control":"no-store",
  "Vary":"Origin",
  ...extra
 }});
}
function result(id:unknown,value:unknown){return {jsonrpc:"2.0",id,result:value};}
function error(id:unknown,code:number,message:string,data?:unknown){return {jsonrpc:"2.0",id,error:{code,message,...(data===undefined?{}:{data})}};}
function toolResult(data:unknown){return {resultType:"complete",_meta:{"io.modelcontextprotocol/serverInfo":{name:"QuOLab Nexus MCP",version:"0.3.0"}},content:[{type:"text",text:JSON.stringify({ok:true,data})}],structuredContent:{ok:true,data}};}
function toolError(message:string){return {resultType:"complete",content:[{type:"text",text:JSON.stringify({ok:false,message})}],isError:true};}
async function body(req:Request){
 const declared=Number(req.headers.get("content-length")||0);if(declared>MAX_BODY)throw new Error("payload_too_large");
 if(!req.body)return "";const reader=req.body.getReader(),parts:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw new Error("payload_too_large");}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}
function adminDb(){
 const secret=env("QUOLAB_NEXUS_SECRET_KEY")||env("QUOLAB_SERVICE_ROLE_KEY")||env("SUPABASE_SERVICE_ROLE_KEY");
 if(!secret)throw new Error("draft_link_service_unavailable");
 return createClient(env("SUPABASE_URL"),secret,{auth:{persistSession:false,autoRefreshToken:false}});
}

async function requireFirstPartyAdmin(clientId:string|null,userId:string){
 if(clientId!==null)throw new Error("first_party_admin_session_required");
 const founderUserId=env("QUOLAB_FOUNDER_USER_ID");
 if(!founderUserId)throw new Error("founder_identity_not_configured");
 if(userId!==founderUserId)throw new Error("founder_user_required");
 const elevated=adminDb();
 const {data:profile,error}=await elevated.from("nexus_user_profiles").select("role,account_status").eq("user_id",userId).maybeSingle();
 if(error||!profile||profile.role!=="admin"||profile.account_status!=="active")throw new Error("active_founder_admin_required");
 return elevated;
}
async function resolveClientAccess(db:any,userId:string):Promise<{clientId:string|null;permissions:Set<string>;callerType:"internal_qnexusai"|"external_ai"}>{
 const {data:rawClientId,error:clientIdError}=await db.rpc("nexus_current_oauth_client_id");
 if(clientIdError)throw new Error("oauth_client_context_unavailable");
 // This client identity comes from the verified-token RPC, never from JSON-RPC arguments.
 // The OAuth grant row must also exist and be active before the external caller is classified.
 const clientId=typeof rawClientId==="string"?rawClientId.trim():"";
 if(!clientId)return {clientId:null,permissions:FULL_CLIENT_PERMISSIONS,callerType:"internal_qnexusai"};
 const {data:grant,error:grantError}=await db.from("nexus_oauth_client_permissions")
  .select("permissions,revoked_at")
  .eq("owner_id",userId)
  .eq("client_id",clientId)
  .maybeSingle();
 if(grantError||!grant||grant.revoked_at)throw new Error("oauth_client_not_authorized");
 const allowed=new Set(["read","write","execute","connectors","share","operator"]);
 const permissions=new Set<string>(Array.isArray(grant.permissions)?grant.permissions.filter((p:unknown)=>typeof p==="string"&&allowed.has(p)) : []);
 if(!permissions.has("read"))throw new Error("oauth_client_read_permission_required");
 return {clientId,permissions,callerType:"external_ai"};
}
async function hashToken(token:string){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function createEditorLink(ownerId:string,draftId:string){
 const raw=crypto.getRandomValues(new Uint8Array(32));let binary="";for(const b of raw)binary+=String.fromCharCode(b);
 const token=btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
 const admin=adminDb();const tokenHash=await hashToken(token);
 const {error:e}=await admin.schema("private").from("quantum_app_draft_link_tokens").insert({token_hash:tokenHash,owner_id:ownerId,draft_id:draftId,scopes:["read","update"],expires_at:new Date(Date.now()+24*60*60*1000).toISOString()});
 if(e)throw new Error("draft_link_create_failed");
 const base=env("QUOLAB_STUDIO_URL")||"https://laffitacamargof-create.github.io/quantum-computing-open-lab/quolab-nexus-app-studio.html";
 return base+"#nexusDraft="+encodeURIComponent(draftId)+"&nexusAccess="+encodeURIComponent(token);
}
async function handleDraftLink(req:Request,origin:string|null):Promise<Response>{
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"},origin);
 let payload:any;try{payload=JSON.parse(await body(req));}catch(e){return reply(400,{error:e instanceof Error?e.message:"invalid_json"},origin);}
 const token=typeof payload.token==="string"?payload.token:"";if(token.length<32||token.length>256)return reply(401,{error:"invalid_link_token"},origin);
 let admin:any;try{admin=adminDb();}catch(_){return reply(503,{error:"draft_link_service_unavailable"},origin);}
 const tokenHash=await hashToken(token);
 const {data:grant,error:grantError}=await admin.schema("private").from("quantum_app_draft_link_tokens").select("owner_id,draft_id,scopes,expires_at,revoked_at").eq("token_hash",tokenHash).maybeSingle();
 if(grantError||!grant||grant.revoked_at||new Date(grant.expires_at).getTime()<=Date.now())return reply(401,{error:"link_expired_or_revoked"},origin);
 const action=String(payload.action||"");
 if(action==="read"){
  if(!grant.scopes.includes("read"))return reply(403,{error:"scope_denied"},origin);
  const {data,error:e}=await admin.from("quantum_app_drafts").select("id,name,description,python_code,html_code,server_url,nexus_slot,nexus_connector_id,manifest,status,version,created_at,updated_at").eq("id",grant.draft_id).eq("owner_id",grant.owner_id).maybeSingle();
  if(e||!data)return reply(404,{error:"draft_not_found"},origin);
  await admin.schema("private").from("quantum_app_draft_link_tokens").update({last_used_at:new Date().toISOString()}).eq("token_hash",tokenHash);
  return reply(200,{ok:true,draft:data},origin);
 }
 if(action==="update"){
  if(!grant.scopes.includes("update"))return reply(403,{error:"scope_denied"},origin);
  const patch:Record<string,unknown>={updated_by_agent:"studio",updated_at:new Date().toISOString()};
  for(const [key,max] of [["name",160],["description",4000],["python_code",500000],["html_code",500000],["server_url",2000],["nexus_connector_id",160]] as const){
   if(payload[key]!==undefined){if(typeof payload[key]!=="string"||payload[key].length>max)return reply(400,{error:"invalid_"+key},origin);patch[key]=payload[key];}
  }
   if(patch.server_url&&!safeEndpoint(String(patch.server_url)))return reply(400,{error:"server_url_must_be_https_without_embedded_credentials_or_query"},origin);
  if(payload.manifest!==undefined){if(!payload.manifest||typeof payload.manifest!=="object"||Array.isArray(payload.manifest))return reply(400,{error:"invalid_manifest"},origin);patch.manifest=payload.manifest};
  if(payload.nexus_slot!==undefined){if(!["cpu","qpu","storage"].includes(payload.nexus_slot))return reply(400,{error:"invalid_nexus_slot"},origin);patch.nexus_slot=payload.nexus_slot};
  if(payload.nexus_connector_id!==undefined){if(typeof payload.nexus_connector_id!=="string"||payload.nexus_connector_id.length>160)return reply(400,{error:"invalid_nexus_connector_id"},origin);patch.nexus_connector_id=payload.nexus_connector_id;}
  const {data,error:e}=await admin.from("quantum_app_drafts").update(patch).eq("id",grant.draft_id).eq("owner_id",grant.owner_id).select("id,name,description,version,status,updated_at").maybeSingle();
  if(e||!data)return reply(404,{error:"draft_update_failed"},origin);
  await admin.from("nexus_agent_activity").insert({owner_id:grant.owner_id,artifact_id:grant.draft_id,actor_type:"external_ai",actor_id:"studio-capability-link",action:"app.studio_save",status:"completed",details:{fields:Object.keys(patch)}});
  await admin.schema("private").from("quantum_app_draft_link_tokens").update({last_used_at:new Date().toISOString()}).eq("token_hash",tokenHash);
  return reply(200,{ok:true,draft:data},origin);
 }
 return reply(400,{error:"unsupported_action"},origin);
}
function limited(id:string){const now=Date.now(),b=buckets.get(id);if(!b||now-b.start>60000){buckets.set(id,{start:now,count:1});return false;}if(b.count>=90)return true;b.count++;return false;}
function str(v:unknown,key:string,max:number,required=false):string|undefined{if(v===undefined&&!required)return;if(typeof v!=="string"||(required&&!v.trim())||v.length>max)throw new Error("invalid_"+key);return v;}
function obj(v:unknown):Record<string,unknown>{if(v===undefined)return {};if(!v||typeof v!=="object"||Array.isArray(v))throw new Error("invalid_object");return v as Record<string,unknown>;}
async function audit(db:any,userId:string,artifactId:string|null,agent:string,action:string,details:Record<string,unknown>={}) {
 const actor="external_ai";
 const safe=Object.fromEntries(Object.entries(details).filter(([k])=>!/secret|token|password|api.?key|credential/i.test(k)));
 const {error:e}=await db.from("nexus_agent_activity").insert({owner_id:userId,artifact_id:artifactId,actor_type:actor,actor_id:agent.slice(0,120),action,status:"completed",details:safe});
 if(e)console.warn("activity_audit_failed",e.code);
}
function validateToolSchema(value:any,schema:any,path="$"):void{
 if(!schema||typeof schema!=="object")throw new Error("operator_schema_invalid");
 const type=schema.type;
 if(type==="object"){
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("operator_arguments_invalid:"+path);
  const properties=schema.properties||{};
  for(const key of schema.required||[])if(!(key in value))throw new Error("operator_arguments_invalid:"+path+"."+key);
  if(schema.additionalProperties===false&&Object.keys(value).some(key=>!(key in properties)))throw new Error("operator_arguments_invalid:"+path);
  for(const [key,item] of Object.entries(value))if(key in properties)validateToolSchema(item,(properties as any)[key],path+"."+key);
 }else if(type==="array"){
  if(!Array.isArray(value))throw new Error("operator_arguments_invalid:"+path);
  if(value.length<(schema.minItems||0)||value.length>(schema.maxItems??1000000))throw new Error("operator_arguments_invalid:"+path);
  if(schema.items)for(let i=0;i<value.length;i++)validateToolSchema(value[i],schema.items,path+"["+i+"]");
 }else if(type==="string"){
  if(typeof value!=="string"||value.length<(schema.minLength||0)||value.length>(schema.maxLength??1000000))throw new Error("operator_arguments_invalid:"+path);
  if(schema.format==="uuid"&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw new Error("operator_arguments_invalid:"+path);
 }else if(type==="integer"){
  if(!Number.isInteger(value)||(schema.minimum!==undefined&&value<schema.minimum)||(schema.maximum!==undefined&&value>schema.maximum))throw new Error("operator_arguments_invalid:"+path);
 }else if(type==="number"){
  if(typeof value!=="number"||!Number.isFinite(value)||(schema.minimum!==undefined&&value<schema.minimum)||(schema.maximum!==undefined&&value>schema.maximum))throw new Error("operator_arguments_invalid:"+path);
 }else if(type==="boolean"&&typeof value!=="boolean")throw new Error("operator_arguments_invalid:"+path);
 else if(type==="null"&&value!==null)throw new Error("operator_arguments_invalid:"+path);
 if(Array.isArray(schema.enum)&&!schema.enum.includes(value))throw new Error("operator_arguments_invalid:"+path);
}
function normalizeNotebookCells(value:unknown,preserveResults=false):Array<any>{
 if(!Array.isArray(value)||value.length<1||value.length>100)throw new Error("invalid_notebook_cells");
 const ids=new Set<string>();
 return value.map((cell:any)=>{
  if(!cell||typeof cell!=="object"||Array.isArray(cell))throw new Error("invalid_notebook_cell");
  const id=str(cell.id,"cell_id",80,true)!;const kind=str(cell.kind,"cell_kind",16,true)!;const source=str(cell.source,"cell_source",20000,true)!;
  if(kind!=="code"&&kind!=="markdown")throw new Error("invalid_notebook_cell_kind");
  if(ids.has(id))throw new Error("duplicate_notebook_cell_id");ids.add(id);
  const normalized:any={id,kind:kind as "code"|"markdown",source};
  if(preserveResults){if(typeof cell.output==="string")normalized.output=cell.output.slice(0,16000);if(cell.execution_status==="completed"||cell.execution_status==="failed")normalized.execution_status=cell.execution_status;if(typeof cell.executed_at==="string")normalized.executed_at=cell.executed_at;}
  return normalized;
 });
}
async function callTool(name:string,a:Record<string,unknown>,db:any,userId:string,accessToken:string="",clientPermissions:Set<string>=FULL_CLIENT_PERMISSIONS,clientId:string|null=null,callerType:"internal_qnexusai"|"external_ai"="external_ai"):Promise<any>{
 if(!canUseTool(name,clientPermissions,clientId))throw new Error("oauth_client_permission_denied:"+permissionForTool(name));
 if(name==="quolab.nexus.capabilities"){
  if(!clientPermissions.has("read"))throw new Error("oauth_client_permission_denied:read");
  const capabilities=clientId===null?catalog.map((module:any)=>({id:module.id,name:module.name,capabilities:module.capabilities})):externalCatalog(clientPermissions);
  return toolResult({ecosystem:"QuOLab Nexus",interface:"MCP",operator_core:"shared",capabilities,task_operations:["submit","get","message","cancel"],notes:["The authenticated gateway selects internal operations.","Execution evidence is distinct from model analysis.","Sensitive operations retain existing approval checks."]});
 }
 if(name==="quolab.nexus.task.submit"){
  if(!clientPermissions.has("operator"))throw new Error("oauth_client_permission_denied:operator");
  const context=obj(a.context);
  const correlationId=safeCorrelationId(a.correlation_id)||safeCorrelationId(a.request_id)||crypto.randomUUID();
  const parentTaskId=str(a.parent_task_id,"parent_task_id",64);
  let history:unknown[]=[];
  if(parentTaskId){
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parentTaskId))throw new Error("invalid_parent_task_id");
   const elevated=adminDb();
   const {data:parent,error:parentError}=await elevated.rpc("qnexus_operator_get_job",{p_job_id:parentTaskId,p_user_id:userId,p_oauth_client_id:clientId||"native"});
   if(parentError||!parent)throw new Error("operator_parent_task_not_found");
   history=Array.isArray(parent.events)?parent.events.slice(-20).map((event:any)=>({participant_type:event.participant_type,message_type:event.message_type,correlation_id:event.correlation_id,content:event.content,created_at:event.created_at})):[];
  }
  const desiredFormat=str(a.desired_format,"desired_format",80);
  const enriched={...context,...(desiredFormat?{desired_format:desiredFormat}:{}),collaboration:{correlation_id:correlationId,...(parentTaskId?{parent_task_id:parentTaskId,history}:{})}};
  const submitted=await callTool("quolab.operator.execute",{goal:a.goal,request_id:a.request_id,context:enriched},db,userId,accessToken,clientPermissions,clientId,callerType);
  const submittedData=submitted.structuredContent?.data;
  if(parentTaskId&&submittedData?.job_id&&!submitted.isError){
   const childId=submittedData.job_id;
   const elevated=adminDb();
   const {error:linkError}=await elevated.rpc("qnexus_operator_add_event",{p_job_id:parentTaskId,p_user_id:userId,p_oauth_client_id:clientId||"native",p_participant_type:callerType==="internal_qnexusai"?"native_qnexusai":"external_ai",p_participant_id:await participantIdFor(clientId,callerType),p_message_type:"follow_up",p_correlation_id:correlationId,p_content:safeOperatorStorage({goal:a.goal,child_task_id:childId})});
   if(linkError){
    const submittedData=submitted.structuredContent?.data;
    return submittedData?toolResult({...sanitizeExternalTask(submittedData),follow_up_link_recorded:false}):submitted;
   }
  }
  return submittedData?toolResult({...sanitizeExternalTask(submittedData),...(parentTaskId&&submittedData.job_id?{follow_up_link_recorded:true}:{})}):submitted;
 }
 if(name==="quolab.nexus.task.get"){
  const task=await callTool("quolab.operator.job.get",{job_id:a.task_id},db,userId,accessToken,clientPermissions,clientId,callerType);
  const taskData=task.structuredContent?.data;
  return taskData?toolResult(sanitizeExternalTask(taskData)):task;
 }
 if(name==="quolab.nexus.task.cancel"){
  return await callTool("quolab.operator.job.cancel",{job_id:a.task_id},db,userId,accessToken,clientPermissions,clientId,callerType);
 }
 if(name==="quolab.nexus.task.message"){
  if(!clientPermissions.has("operator"))throw new Error("oauth_client_permission_denied:operator");
  const taskId=str(a.task_id,"task_id",64,true)!;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(taskId))throw new Error("invalid_task_id");
  const messageType=str(a.message_type,"message_type",32,true)!;
  if(!["analysis","review","correction","context","follow_up"].includes(messageType))throw new Error("invalid_task_message_type");
  const message=str(a.content,"content",12000,true)!;
  const elevated=adminDb();
  const {data:job,error:jobError}=await elevated.rpc("qnexus_operator_get_job",{p_job_id:taskId,p_user_id:userId,p_oauth_client_id:clientId||"native"});
  if(jobError||!job)throw new Error("operator_task_not_found");
  const {data:event,error:eventError}=await elevated.rpc("qnexus_operator_add_event",{p_job_id:taskId,p_user_id:userId,p_oauth_client_id:clientId||"native",p_participant_type:callerType==="internal_qnexusai"?"native_qnexusai":"external_ai",p_participant_id:await participantIdFor(clientId,callerType),p_message_type:messageType,p_correlation_id:safeCorrelationId(a.correlation_id),p_content:safeOperatorStorage({text:message})});
  if(eventError||!event)throw new Error("operator_task_message_store_failed");
  await audit(db,userId,null,"external_ai","operator.task.message",{task_id:taskId,event_id:event.id,message_type:messageType});
  return toolResult({accepted:true,task_id:taskId,event:sanitizeExternalTask(event)});
 }
 if(name==="quolab.circuit_researcher.import_code"){
  const source=str(a.source_code,"source_code",50000,true)!;
  if(!source.trim())throw new Error("researcher_source_code_required");
  const encoded=encodeURIComponent(source);
  if(encoded.length>70000)throw new Error("researcher_payload_too_large");
  const base="https://laffitacamargof-create.github.io/quantum-computing-open-lab/quolab-nexus-circuit-researcher.html";
  const researcherUrl=base+"#source="+encoded;
  await audit(db,userId,null,String(a.agent||"external_ai").slice(0,80),"circuit_researcher.import_code",{source_bytes:new TextEncoder().encode(source).length,execution_profile:"founder_cpu_local"});
  return toolResult({researcher_url:researcherUrl,source_bytes:new TextEncoder().encode(source).length,execution_profile:"Founder CPU",routing:false,remote_execution:false,parser:"restricted_framework_parser",frameworks:["Qiskit","Cirq","PennyLane","Amazon Braket"],max_qubits:8,ready:true,limitations:["Only recognized straight-line circuit declarations and gate calls","No arbitrary Python execution, eval, imports, loops or dynamic control flow","No measurement collapse, noise, classical feed-forward or QPU execution"]});
 }
 if(name==="quolab.circuit_researcher.prepare"){
  const circuit=obj(a.circuit);
  const n=Number(circuit.n);
  const gates=Array.isArray(circuit.gates)?circuit.gates:[];
  const supported=new Set(["I","ID","X","Y","Z","H","S","SDG","SDAG","T","TDG","TDAG","SX","RX","RY","RZ","P","U","CX","CNOT","CY","CZ","CH","CP","CRX","CRY","CRZ","SWAP","CCX","TOFFOLI","CCZ","CSWAP","CSW","FREDKIN","MEASURE"]);
  if(!Number.isInteger(n)||n<1||n>8||gates.length>150)throw new Error("researcher_circuit_limit_exceeded");
  const normalized=gates.map((raw,index)=>{
   const gate=obj(raw),g=String(gate.g||"").toUpperCase();
   if(!supported.has(g))throw new Error("researcher_unsupported_gate:"+g);
   const c=Array.isArray(gate.c)?gate.c:[],t=Array.isArray(gate.t)?gate.t:[];
   if([...c,...t].some(q=>!Number.isInteger(q)||q<0||q>=n)||new Set([...c,...t]).size!==c.length+t.length)throw new Error("researcher_invalid_qubit_index:"+index);
   const controlled=["CX","CNOT","CY","CZ","CH","CP","CRX","CRY","CRZ"].includes(g);
   const expectedControls=g==="CCX"||g==="TOFFOLI"||g==="CCZ"?2:g==="CSWAP"||g==="CSW"||g==="FREDKIN"?1:controlled?1:0;
   const expectedTargets=g==="SWAP"?2:g==="CSWAP"||g==="CSW"||g==="FREDKIN"?2:1;
   if(c.length!==expectedControls||t.length!==expectedTargets)throw new Error("researcher_invalid_gate_wires:"+index);
   const p=Array.isArray(gate.p)?gate.p:[];
   const parameterCount=["RX","RY","RZ","P","CP","CRX","CRY","CRZ"].includes(g)?1:g==="U"?3:0;
   if(p.length!==parameterCount||p.some(v=>typeof v!=="number"||!Number.isFinite(v)))throw new Error("researcher_invalid_gate_parameters:"+index);
   return {g,c,t,...(p.length?{p}:{})};
  });
  const init=Array.isArray(circuit.init)?circuit.init:undefined;
  if(init&&(init.length!==n||init.some(x=>!["0","1","+","-","i","-i"].includes(String(x)))))throw new Error("researcher_invalid_initial_state");
  const payload={title:String(circuit.title||"").slice(0,160),n,...(init?{init}:{}),gates:normalized};
  const encoded=encodeURIComponent(JSON.stringify(payload));
  if(encoded.length>45000)throw new Error("researcher_payload_too_large");
  const base="https://laffitacamargof-create.github.io/quantum-computing-open-lab/quolab-nexus-circuit-researcher.html";
  const researcherUrl=base+"#circuit="+encoded;
  await audit(db,userId,null,String(a.agent||"external_ai").slice(0,80),"circuit_researcher.prepare",{qubits:n,gate_count:normalized.length});
  return toolResult({researcher_url:researcherUrl,qubits:n,gate_count:normalized.length,mode:"ideal_noiseless",max_qubits:8,limitations:["No measurement collapse","No noise or classical feed-forward","No QPU execution"],ready:true});
 }
 if(name==="quolab.operator.status"){
  const endpoint=trimTrailingSlashes(safeEndpoint(env("QUOLAB_OPERATOR_URL")));
  const serviceKey=env("QUOLAB_OPERATOR_API_KEY");
  if(!endpoint||!serviceKey)return toolResult({available:false,status:"not_configured",service_auth_configured:Boolean(serviceKey),model_configured:false,fallback:"direct_large_model"});
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),5000);
  try{const response=await fetch(endpoint+"/operator-health",{headers:{Accept:"application/json"},signal:controller.signal});if(!response.ok)return toolResult({available:false,status:"unreachable",model_configured:false,fallback:"direct_large_model"});const health=await response.json();const ready=health?.status==="ready"&&health?.model_configured===true;return toolResult({available:ready,service_reachable:true,status:health?.status||"unknown",model_configured:health?.model_configured===true,execution_authority:"none",fallback:ready?"none":"direct_large_model"});}
  catch(_){return toolResult({available:false,status:"unreachable",model_configured:false,fallback:"direct_large_model"});}
  finally{clearTimeout(timeout);}
 }
 if(name==="quolab.operator.plan"){
  const goal=str(a.goal,"goal",12000,true)!;const agent=str(a.agent,"agent",80)||"qnexusai";
  if(agent!=="qnexusai")throw new Error("native_operator_agent_required");
  const endpoint=trimTrailingSlashes(safeEndpoint(env("QUOLAB_OPERATOR_URL")));
  const apiKey=env("QUOLAB_OPERATOR_API_KEY");
  if(!endpoint||!apiKey)return toolResult({available:false,mode:"direct",reason:"operator_not_configured",steps:[],next_action:"Execute the large-model action plan directly."});
  const nativeTools=[
   {name:"quolab.browser.navigate",description:"Navigate the native QNexusAi shell to a supported QuOLab module before operating it.",inputSchema:{type:"object",properties:{screen:{type:"string",enum:["projects","architect","architect-pro","circuit-researcher","quantum-puzzle","quantum-app-studio","nexus-connectors","help"]}},required:["screen"],additionalProperties:false}},
   {name:"quolab.browser.domain_operation",description:"Perform one bounded action in a currently loaded QuOLab browser module. Choose only supported module-operation pairs.",inputSchema:{type:"object",properties:{module:{type:"string",enum:["architect","architect-pro","quantum-puzzle","quantum-app-studio","projects","nexus-connectors","help"]},operation:{type:"string",enum:["set_code","run","noise","add_cell","set_markdown","load_circuit","import_code","set_step","play","pause","get_state","ui_action"]},arguments:{type:"object"}},required:["module","operation","arguments"],additionalProperties:false}}
  ];
  const request={protocol_version:OPERATOR_PROTOCOL_VERSION,request_id:crypto.randomUUID(),goal:redactOperatorText(goal),catalog_version:"1.0.0",available_tools:nativeTools,context:redactOperatorContext(obj(a.context)),caller_type:"internal_qnexusai" as const,agent:"qnexusai" as const};
  if(!validateOperatorRequest(request))return toolResult({available:false,mode:"direct",reason:"operator_request_contract_rejected",steps:[],next_action:"Execute the large-model action plan directly."});
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),30000);
  try{
   const response=await fetch(endpoint+"/v1/operate",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json","Accept":"application/json"},signal:controller.signal,body:JSON.stringify(request)});
   if(!response.ok)return toolResult({available:false,mode:"direct",reason:"operator_http_"+response.status,steps:[],next_action:"Execute the large-model action plan directly."});
   const plan=await response.json();
   if(!validateOperatorPlan(plan,request)||plan.steps.length>20||JSON.stringify(plan.steps).length>64000)return toolResult({available:false,mode:"direct",reason:"operator_invalid_or_empty_plan",steps:[],next_action:"Execute the large-model action plan directly."});
   for(const step of plan.steps){
    const args=step&&step.arguments;
    if(!step||!args||typeof args!=="object"||Array.isArray(args))return toolResult({available:false,mode:"direct",reason:"operator_step_invalid",steps:[],next_action:"Execute the large-model action plan directly."});
    if(step.tool==="quolab.browser.navigate"){
     const screen=str(args.screen,"screen",40,true)!;if(!["projects","architect","architect-pro","circuit-researcher","quantum-puzzle","quantum-app-studio","nexus-connectors","help"].includes(screen))return toolResult({available:false,mode:"direct",reason:"operator_navigation_preflight_rejected",steps:[],next_action:"Execute the large-model action plan directly."});
    }else if(step.tool==="quolab.browser.domain_operation"){
     const module=str(args.module,"module",40,true)!;const operation=str(args.operation,"operation",30,true)!;const allowed:Record<string,string[]>={architect:["set_code","run","noise"],"architect-pro":["add_cell","set_code","set_markdown","run","noise"],"circuit-researcher":["load_circuit","import_code","set_step","play","pause","get_state"],"quantum-puzzle":["ui_action"],"quantum-app-studio":["ui_action"],projects:["ui_action"],"nexus-connectors":["ui_action"],help:["ui_action"]};
     if(!allowed[module]?.includes(operation))return toolResult({available:false,mode:"direct",reason:"operator_step_preflight_rejected",steps:[],next_action:"Execute the large-model action plan directly."});
    }else return toolResult({available:false,mode:"direct",reason:"operator_tool_not_allowed",steps:[],next_action:"Execute the large-model action plan directly."});
    if(JSON.stringify(args).length>24000||containsSensitiveOperatorData(args))return toolResult({available:false,mode:"direct",reason:"operator_step_preflight_rejected",steps:[],next_action:"Execute the large-model action plan directly."});
   }
   return toolResult({available:true,mode:"operator_plan",plan_id:String(plan.plan_id||""),steps:safeOperatorStorage(plan.steps),execution:"not_started",large_model_verification_required:true});
  }catch(e){return toolResult({available:false,mode:"direct",reason:e instanceof Error?e.message:"operator_unavailable",steps:[],next_action:"Execute the large-model action plan directly."});}
  finally{clearTimeout(timeout);}
 }
 if(name==="quolab.operator.execute"){
  const goal=str(a.goal,"goal",12000,true)!;
  // The gateway, not the external caller, resolves the live internal tool catalog.
  const firstPartyOnly=new Set(["quolab.puzzle.list_pending_submissions","quolab.puzzle.get_pending_submission","quolab.puzzle.review_submission"]);
  const allowed=toolDefs.filter(t=>canUseTool(t.name,clientPermissions,clientId)&&!t.name.startsWith("quolab.operator.")&&!t.name.startsWith("quolab.oauth.clients.")&&!t.name.startsWith("quolab.nexus.")&&!firstPartyOnly.has(t.name)).map(t=>t.name);
  if(!allowed.length)throw new Error("operator_no_authorized_capabilities");
  const endpoint=trimTrailingSlashes(safeEndpoint(env("QUOLAB_OPERATOR_URL")));
  const apiKey=env("QUOLAB_OPERATOR_API_KEY");
  if(!endpoint||!apiKey)return toolResult({available:false,mode:"direct",reason:"operator_not_configured",next_action:"The shared operator is not configured. No task was executed; configure the shared operator service before enabling external task submission."});
  const requestId=safeCorrelationId(a.request_id)||crypto.randomUUID();
  if(!/^[A-Za-z0-9._:-]{8,128}$/.test(requestId))throw new Error("invalid_operator_request_id");
  const request={
   protocol_version:OPERATOR_PROTOCOL_VERSION,
   request_id:requestId,
   goal:redactOperatorText(goal),
   catalog_version:"1.0.0",
   available_tools:toolDefs.filter(t=>allowed.includes(t.name)).map(t=>({name:t.name,inputSchema:t.inputSchema})),
   context:redactOperatorContext(obj(a.context)),
   caller_type:callerType,
   agent:callerType==="internal_qnexusai"?"qnexusai":"external_ai"
  };
  if(!validateOperatorRequest(request))return toolResult({available:false,mode:"direct",reason:"operator_request_contract_rejected",next_action:"The shared operator request was rejected. No operation was executed; configure or repair the shared operator before retrying."});
  const goalHash=await sha256Hex(JSON.stringify({goal:request.goal,catalog_version:request.catalog_version,available_tools:request.available_tools,context:request.context,caller_type:request.caller_type,agent:request.agent}));
  let queueDb:any,job:any,workerId="mcp:"+requestId;
  try{
   queueDb=adminDb();
   const {data,error}=await queueDb.rpc("qnexus_operator_enqueue",{p_user_id:userId,p_oauth_client_id:clientId||"native",p_request_id:requestId,p_goal_hash:goalHash,p_request_payload:safeOperatorStorage({protocol_version:OPERATOR_PROTOCOL_VERSION,goal:request.goal,authorized_tool_count:allowed.length,context:request.context})});
   if(error)throw error;
   const rows=Array.isArray(data)?data:(data?[data]:[]);
   if(!rows.length)throw new Error("operator_queue_enqueue_empty");
   job=rows[0];
  }catch(e){
   return toolResult({available:false,mode:"direct",reason:"operator_queue_not_ready",detail:e instanceof Error?e.message.slice(0,160):"queue_unavailable",next_action:"The durable operator queue is not installed or reachable. No operator step was executed; continue directly with the large model."});
  }
  if(job.stored_goal_hash!==goalHash)return toolResult({available:false,mode:"rejected",reason:"operator_request_id_conflict",job_id:job.job_id,next_action:"This request_id was already used for a different goal. Submit a new request_id; no step was executed."});
  if(job.was_created!==true){
   if(job.job_state==="completed"&&job.result_payload)return toolResult({...job.result_payload,idempotent_replay:true,job_id:job.job_id});
   return toolResult({available:true,mode:"queued",job_id:job.job_id,state:job.job_state,idempotent_replay:true,execution:"not_replayed",next_action:"This request_id already exists. Do not replay its steps; inspect the saved job result or status."});
  }
  await queueDb.rpc("qnexus_operator_record_usage",{p_user_id:userId,p_oauth_client_id:clientId||"native",p_job_id:job.job_id,p_event_type:"job_enqueued",p_units:1,p_metadata:{request_id:requestId,caller_type:callerType}});
  const {data:startData,error:startError}=await queueDb.rpc("qnexus_operator_start_job",{p_job_id:job.job_id,p_worker_id:workerId,p_lease_seconds:180});
  if(startError||startData!==true)return toolResult({available:true,mode:"queued",job_id:job.job_id,state:"queued",next_action:"The job was durably accepted but could not be claimed by this gateway instance. Do not replay it with a new request_id."});
  await queueDb.rpc("qnexus_operator_record_usage",{p_user_id:userId,p_oauth_client_id:clientId||"native",p_job_id:job.job_id,p_event_type:"job_started",p_units:1,p_metadata:{request_id:requestId}});
  await recordOperatorEvent(userId,clientId,job.job_id,"system","progress",String((request.context as any)?.collaboration?.correlation_id||requestId),{state:"running",request_id:requestId});
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),30000);let plan:any;
  try{
   const response=await fetch(endpoint+"/v1/operate",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json","Accept":"application/json"},signal:controller.signal,body:JSON.stringify(request)});
   if(!response.ok)throw new Error("operator_http_"+response.status);
   plan=await response.json();
  }catch(e){
   await queueDb.rpc("qnexus_operator_finish_job",{p_job_id:job.job_id,p_worker_id:workerId,p_state:"failed",p_result:{request_id:requestId,reason:"operator_unavailable"},p_error_code:e instanceof Error?e.message.slice(0,160):"operator_unavailable"});
   return toolResult({available:false,mode:"direct",job_id:job.job_id,reason:e instanceof Error?e.message:"operator_unavailable",next_action:"The durable job is recorded as failed before any step ran. Continue directly with the authenticated large model."});
  }finally{clearTimeout(timeout);}
  if(!validateOperatorPlan(plan,request)){
   await queueDb.rpc("qnexus_operator_finish_job",{p_job_id:job.job_id,p_worker_id:workerId,p_state:"failed",p_result:{request_id:requestId,reason:"operator_v1_plan_invalid"},p_error_code:"operator_v1_plan_invalid"});
   return toolResult({available:false,mode:"direct",job_id:job.job_id,reason:"operator_v1_plan_invalid_or_legacy",protocol_version:OPERATOR_PROTOCOL_VERSION,next_action:"The operator must implement protocol v1.0.0 and echo request_id with unique step_id values. No plan step was executed; continue directly with the large model."});
  }
  try{
   for(const step of plan.steps){
    const definition=toolDefs.find(item=>item.name===step.tool);
    if(!definition)throw new Error("operator_tool_definition_missing");
    validateToolSchema(step.arguments,definition.inputSchema);
    if(containsSensitiveOperatorData(step.arguments))throw new Error("operator_plan_contains_sensitive_argument");
   }
  }catch(e){
   await queueDb.rpc("qnexus_operator_finish_job",{p_job_id:job.job_id,p_worker_id:workerId,p_state:"failed",p_result:{request_id:requestId,reason:"operator_plan_preflight_failed"},p_error_code:e instanceof Error?e.message.slice(0,160):"operator_plan_preflight_failed"});
   return toolResult({available:false,mode:"direct",job_id:job.job_id,reason:e instanceof Error?e.message:"operator_plan_preflight_failed",next_action:"The plan failed preflight. No operation step was executed; continue directly with the large model."});
  }
  const results:any[]=[];
  let cancellationRequested=false;
  for(let i=0;i<plan.steps.length;i++){
   const {data:currentJob,error:currentJobError}=await queueDb.rpc("qnexus_operator_get_job",{p_job_id:job.job_id,p_user_id:userId,p_oauth_client_id:clientId||"native"});
   if(currentJobError){results.push({step_id:plan.steps[i].step_id,tool:plan.steps[i].tool,status:"rejected",error_code:"cancellation_state_unavailable"});break;}
   if(currentJob?.job?.cancel_requested_at){cancellationRequested=true;break;}
   if(currentJob?.job?.state!=="running"||currentJob?.job?.lease_owner!==workerId){results.push({step_id:plan.steps[i].step_id,tool:plan.steps[i].tool,status:"rejected",error_code:"operator_lease_lost"});break;}
   const {data:leaseRenewed,error:leaseError}=await queueDb.rpc("qnexus_operator_renew_job_lease",{p_job_id:job.job_id,p_worker_id:workerId,p_lease_seconds:180});
   if(leaseError||leaseRenewed!==true){results.push({step_id:plan.steps[i].step_id,tool:plan.steps[i].tool,status:"rejected",error_code:"operator_lease_renewal_failed"});break;}
   const step=plan.steps[i];
   await recordOperatorEvent(userId,clientId,job.job_id,"operator","progress",String((request.context as any)?.collaboration?.correlation_id||requestId),{step_id:step.step_id,tool:step.tool,ordinal:i,state:"running"});
   const argsHash=await sha256Hex(JSON.stringify(step.arguments));
   const {data:stepStarted,error:stepStartError}=await queueDb.rpc("qnexus_operator_start_step",{p_job_id:job.job_id,p_step_id:step.step_id,p_ordinal:i,p_tool_name:step.tool,p_arguments_hash:argsHash});
   if(stepStartError||stepStarted!==true){results.push({step_id:step.step_id,tool:step.tool,status:"rejected",error_code:"step_idempotency_conflict"});break;}
   try{
    const outcome=await callTool(step.tool,step.arguments,db,userId,accessToken,clientPermissions,clientId,callerType);
    const ok=!outcome.isError;
    const safeResult=safeOperatorStorage(outcome.structuredContent||outcome.content);
    const item={step_id:step.step_id,tool:step.tool,status:ok?"completed":"failed",result:safeResult,evidence:ok?{kind:"tool_result",reference:requestId+":"+step.step_id}:undefined,error_code:ok?undefined:"tool_execution_failed"};
    results.push(item);
    await queueDb.rpc("qnexus_operator_finish_step",{p_job_id:job.job_id,p_step_id:step.step_id,p_state:ok?"completed":"failed",p_result:safeResult,p_evidence:item.evidence||null,p_error_code:ok?null:"tool_execution_failed"});
    await recordOperatorEvent(userId,clientId,job.job_id,"operator",ok?"evidence":"progress",String((request.context as any)?.collaboration?.correlation_id||requestId),{step_id:step.step_id,tool:step.tool,status:item.status,evidence:item.evidence||null,error_code:item.error_code||null});
    await queueDb.rpc("qnexus_operator_record_usage",{p_user_id:userId,p_oauth_client_id:clientId||"native",p_job_id:job.job_id,p_event_type:ok?"step_completed":"step_failed",p_units:1,p_metadata:{step_id:step.step_id,tool:step.tool}});
    if(!ok)break;
   }catch(e){
    const code=e instanceof Error?e.message.slice(0,160):"operation_failed";
    results.push({step_id:step.step_id,tool:step.tool,status:"failed",error_code:code});
    await queueDb.rpc("qnexus_operator_finish_step",{p_job_id:job.job_id,p_step_id:step.step_id,p_state:"failed",p_result:null,p_evidence:null,p_error_code:code});
    await queueDb.rpc("qnexus_operator_record_usage",{p_user_id:userId,p_oauth_client_id:clientId||"native",p_job_id:job.job_id,p_event_type:"step_failed",p_units:1,p_metadata:{step_id:step.step_id,tool:step.tool}});
    break;
   }
  }
  const execution=buildOperatorExecution(requestId,plan.plan_id,results,cancellationRequested);
  const finalState=execution.status==="cancelled"?"cancelled":execution.status==="completed"?"completed":execution.status==="partial"?"partial":"failed";
  const {error:finishError}=await queueDb.rpc("qnexus_operator_finish_job",{p_job_id:job.job_id,p_worker_id:workerId,p_state:finalState,p_result:safeOperatorStorage(execution),p_error_code:null});
  if(finishError)console.warn("operator_job_finish_failed",finishError.code);
  await queueDb.rpc("qnexus_operator_record_usage",{p_user_id:userId,p_oauth_client_id:clientId||"native",p_job_id:job.job_id,p_event_type:finalState==="completed"?"job_completed":finalState==="partial"?"job_partial":finalState==="cancelled"?"job_cancelled":"job_failed",p_units:1,p_metadata:{plan_id:plan.plan_id,steps:results.length}});
  await recordOperatorEvent(userId,clientId,job.job_id,"system","progress",String((request.context as any)?.collaboration?.correlation_id||requestId),{state:finalState,request_id:requestId,plan_id:plan.plan_id,completed_steps:results.filter((r:any)=>r.status==="completed").length,total_steps:plan.steps.length});
  await audit(db,userId,null,callerType==="internal_qnexusai"?"qnexusai":"external_ai","operator.execute",{request_id:requestId,job_id:job.job_id,plan_id:plan.plan_id,protocol_version:OPERATOR_PROTOCOL_VERSION,steps:results.length,status:execution.status});
  return toolResult({available:true,job_id:job.job_id,mode:"operator",...execution,next_action:execution.status==="completed"?"Return the results to the large model for domain-level correctness review against the original request.":execution.status==="cancelled"?"Cancellation was observed between steps. Review completed-step evidence before submitting any follow-up.":"The plan stopped at the first failed step. The large model must inspect partial results and continue from the first uncompleted step; do not replay completed steps."});
 }
 if(name==="quolab.operator.job.get"){
  const jobId=str(a.job_id,"job_id",64,true)!;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId))throw new Error("invalid_job_id");
  const elevated=adminDb();
  const {data,error}=await elevated.rpc("qnexus_operator_get_job",{p_job_id:jobId,p_user_id:userId,p_oauth_client_id:clientId||"native"});
  if(error)throw new Error("operator_job_status_unavailable");
  if(!data)return toolResult({found:false,job_id:jobId});
  return toolResult({found:true,...data});
 }
 if(name==="quolab.operator.job.cancel"){
  const jobId=str(a.job_id,"job_id",64,true)!;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId))throw new Error("invalid_job_id");
  const elevated=adminDb();
  const {data,error}=await elevated.rpc("qnexus_operator_cancel_job",{p_job_id:jobId,p_user_id:userId,p_oauth_client_id:clientId||"native"});
  if(error)throw new Error("operator_job_cancel_unavailable");
  return toolResult({job_id:jobId,cancellation_requested:data===true});
 }
 if(name==="quolab.ecosystem.describe")return toolResult({name:"QuOLab Nexus",roles:{small_operator:"Optional operational specialist; interprets requests, knows tools and performs deterministic operations. It is not the physics/programming reasoner.",large_reasoner:"Selected by native agent through Nexus Connectors, or supplied by external AI; performs deep reasoning, mathematics, physics and programming."},fallback:"If the small operator is unavailable, the large model/client calls the same operation tools directly. Native large-model selection remains independent.",modules:catalog});
 if(name==="quolab.runtime.status"||name==="quolab.runtime.execute_python"){
  const runtime=trimTrailingSlashes(safeEndpoint(env("QUOLAB_RUNTIME_URL")||"https://francilaffita1027-qcol-motor.hf.space"));
  if(!runtime)throw new Error("runtime_not_configured");
  if(name==="quolab.runtime.status"){
   const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),8000);
   try{
    const response=await fetch(runtime+"/health",{headers:{"Accept":"application/json"},signal:controller.signal});
    const data=await response.json();
    const securityReady=response.ok&&data?.identity?.provider==="supabase-auth"&&data?.identity?.configured===true&&data?.identity?.requires_signed_in_active_user===true&&data?.identity?.requires_oauth_execute_permission===true&&data?.sandbox?.ready===true;
    return toolResult({available:response.ok,security_ready:securityReady,health:data});
   }catch(e){throw new Error(e instanceof Error?e.message:"runtime_health_check_failed");}
   finally{clearTimeout(timeout);}
  }
  if(!accessToken)throw new Error("runtime_user_access_token_required");
  const healthController=new AbortController();const healthTimeout=setTimeout(()=>healthController.abort(),8000);
  try{
   const healthResponse=await fetch(runtime+"/health",{headers:{"Accept":"application/json"},signal:healthController.signal});
   const health=await healthResponse.json();
   const securityReady=healthResponse.ok&&health?.identity?.provider==="supabase-auth"&&health?.identity?.configured===true&&health?.identity?.requires_signed_in_active_user===true&&health?.identity?.requires_oauth_execute_permission===true&&health?.sandbox?.ready===true;
   if(!securityReady)throw new Error("runtime_security_not_ready");
  }finally{clearTimeout(healthTimeout);}
  const code=str(a.code,"code",20000,true)!;
  if(!code.trim())throw new Error("code_required");
  const requestId=str(a.request_id,"request_id",80)||crypto.randomUUID();
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),120000);
  try{
   const response=await fetch(runtime+"/run",{method:"POST",headers:{"Authorization":"Bearer "+accessToken,"Content-Type":"application/json","Accept":"application/json","X-QuOLab-Request-Id":requestId},signal:controller.signal,body:JSON.stringify({code})});
   let data:any;try{data=await response.json();}catch(_){data={error:"runtime_invalid_response"};}
   if(!response.ok)throw new Error("runtime_http_"+response.status+":"+(String(data.error||data.output||"execution_failed").slice(0,240)));
   await audit(db,userId,null,String(a.agent||"external_ai").slice(0,80),"runtime.execute_python",{request_id:requestId,code_bytes:new TextEncoder().encode(code).length,success:data.success===true});
   return toolResult({request_id:requestId,execution:data});
  }catch(e){throw new Error(e instanceof Error?e.message:"runtime_execution_failed");}
  finally{clearTimeout(timeout);}
 }
 if(name==="quolab.quantum.circuit.create"||name==="quolab.quantum.notebook.create"){
  const workspaceId=str(a.workspace_id,"workspace_id",80,true)!;const title=str(a.title,"title",200,true)!;const agent=str(a.agent,"agent",80)||"external_ai";
  const {data:workspace,error:we}=await db.from("nexus_agent_workspaces").select("id").eq("id",workspaceId).eq("owner_id",userId).maybeSingle();
  if(we||!workspace)throw new Error("workspace_not_found_or_not_owned");
  let artifactType="quantum_circuit",moduleId="architect",payload:Record<string,unknown>={};
  if(name==="quolab.quantum.circuit.create"){
   const source=str(a.qiskit_code,"qiskit_code",20000,true)!;
   payload={format:"qiskit",source,description:str(a.description,"description",2000)||"",execution:null};
  }else{
   artifactType="quantum_notebook";moduleId="architect-pro";
   const cells=normalizeNotebookCells(a.cells);
   payload={format:"quolab-notebook-v1",cells};
  }
  const {data,error:e}=await db.from("nexus_agent_artifacts").insert({workspace_id:workspaceId,owner_id:userId,artifact_type:artifactType,module_id:moduleId,title,payload,created_by_agent:agent,updated_by_agent:agent}).select("id,workspace_id,artifact_type,module_id,title,status,version,payload,created_at,updated_at").single();
  if(e||!data)throw new Error("quantum_artifact_create_failed");
  await audit(db,userId,data.id,agent,name==="quolab.quantum.circuit.create"?"quantum.circuit.create":"quantum.notebook.create",{workspace_id:workspaceId});
  return toolResult(data);
 }
 if(name==="quolab.quantum.circuit.get"||name==="quolab.quantum.notebook.get"){
  const id=str(a.artifact_id,"artifact_id",80,true)!;const expected=name.endsWith("circuit.get")?"quantum_circuit":"quantum_notebook";
  const {data,error:e}=await db.from("nexus_agent_artifacts").select("id,workspace_id,owner_id,artifact_type,module_id,title,payload,status,version,created_by_agent,updated_by_agent,created_at,updated_at").eq("id",id).eq("artifact_type",expected).maybeSingle();
  if(e||!data)throw new Error("quantum_artifact_not_found_or_not_shared");
  await audit(db,userId,id,"external_ai",expected==="quantum_circuit"?"quantum.circuit.get":"quantum.notebook.get");
  return toolResult(data);
 }
 if(name==="quolab.quantum.circuit.update"||name==="quolab.quantum.notebook.update"){
  const id=str(a.artifact_id,"artifact_id",80,true)!;const agent=str(a.agent,"agent",80)||"external_ai";
  const expected=name.includes("circuit")?"quantum_circuit":"quantum_notebook";
  const {data:current,error:readError}=await db.from("nexus_agent_artifacts").select("id,title,payload,version").eq("id",id).eq("artifact_type",expected).maybeSingle();
  if(readError||!current)throw new Error("quantum_artifact_not_found_or_not_writable");
  const patch:Record<string,unknown>={updated_by_agent:agent,updated_at:new Date().toISOString()};
  const title=str(a.title,"title",200);if(title!==undefined)patch.title=title;
  const payload={...(current.payload||{})};
  if(expected==="quantum_circuit"&&a.qiskit_code!==undefined){payload.source=str(a.qiskit_code,"qiskit_code",20000,true)!;payload.format="qiskit";}
  if(expected==="quantum_notebook"&&a.cells!==undefined)payload.cells=normalizeNotebookCells(a.cells);
  if(a.qiskit_code!==undefined||a.cells!==undefined)patch.payload=payload;
  let update=db.from("nexus_agent_artifacts").update(patch).eq("id",id).eq("artifact_type",expected);
  if(a.expected_version!==undefined){const version=Number(a.expected_version);if(!Number.isInteger(version)||version<1)throw new Error("invalid_expected_version");update=update.eq("version",version);}
  const {data,error:e}=await update.select("id,workspace_id,artifact_type,module_id,title,payload,status,version,updated_at").maybeSingle();
  if(e||!data)throw new Error("quantum_artifact_update_conflict_or_denied");
  await audit(db,userId,id,agent,expected==="quantum_circuit"?"quantum.circuit.update":"quantum.notebook.update",{version:data.version});
  return toolResult(data);
 }
 if(name==="quolab.quantum.circuit.run"||name==="quolab.quantum.notebook.execute_cell"){
  const id=str(a.artifact_id,"artifact_id",80,true)!;const isCircuit=name==="quolab.quantum.circuit.run";const expected=isCircuit?"quantum_circuit":"quantum_notebook";
  const {data:artifact,error:readError}=await db.from("nexus_agent_artifacts").select("id,workspace_id,owner_id,title,payload,version").eq("id",id).eq("artifact_type",expected).maybeSingle();
  if(readError||!artifact)throw new Error("quantum_artifact_not_found_or_not_executable");
  if(artifact.owner_id!==userId){
   const {data:share,error:shareError}=await db.from("nexus_agent_artifact_shares").select("permissions").eq("artifact_id",id).eq("owner_id",artifact.owner_id).eq("grantee_user_id",userId).is("revoked_at",null).maybeSingle();
   if(shareError||!share||!Array.isArray(share.permissions)||!share.permissions.includes("execute"))throw new Error("artifact_execution_not_authorized");
  }
  let code="";
  if(isCircuit)code=str((artifact.payload||{}).source,"qiskit_code",20000,true)!;
  else{
   const cellId=str(a.cell_id,"cell_id",80,true)!;const cells=normalizeNotebookCells((artifact.payload||{}).cells,true);
   const cell=cells.find((item:any)=>item.id===cellId);
   if(!cell)throw new Error("notebook_cell_not_found");
   if(cell.kind!=="code")throw new Error("notebook_cell_is_not_executable");
   code=cell.source;
  }
  const requestId=str(a.request_id,"request_id",80)||crypto.randomUUID();
  const executionResult=await callTool("quolab.runtime.execute_python",{code,request_id:requestId,agent:String(a.agent||"external_ai")},db,userId,accessToken,clientPermissions,clientId,callerType);
  if((executionResult as any).isError)throw new Error("quantum_runtime_execution_failed");
  const execution=(executionResult as any).structuredContent?.data?.execution;
  if(!execution)throw new Error("quantum_runtime_missing_execution_receipt");
  let persisted=false;
  const payload={...(artifact.payload||{})};
  if(isCircuit){
   payload.execution={request_id:requestId,success:execution.success===true,output:String(execution.output||"").slice(0,16000),executed_at:new Date().toISOString()};
  }else{
   const cells=normalizeNotebookCells(payload.cells,true);
   const cellIndex=cells.findIndex((item:any)=>item.id===String(a.cell_id));
   if(cellIndex<0)throw new Error("notebook_cell_not_found_after_execution");
   cells[cellIndex]={...cells[cellIndex],output:String(execution.output||"").slice(0,16000),execution_status:execution.success===true?"completed":"failed",executed_at:new Date().toISOString()};
   payload.cells=cells;payload.last_execution={cell_id:String(a.cell_id),request_id:requestId,success:execution.success===true};
  }
  const {data:updated,error:updateError}=await db.from("nexus_agent_artifacts").update({payload,updated_by_agent:String(a.agent||"external_ai").slice(0,80)}).eq("id",id).eq("version",artifact.version).select("id,version,updated_at").maybeSingle();
  persisted=!updateError&&!!updated;
  await audit(db,userId,id,String(a.agent||"external_ai").slice(0,80),isCircuit?"quantum.circuit.run":"quantum.notebook.execute_cell",{request_id:requestId,success:execution.success===true,persisted});
  return toolResult({artifact_id:id,request_id:requestId,execution,persisted,version_before_execution:artifact.version,verification_required:true});
 }
 if(name==="quolab.resources.list")return toolResult(catalog);
 if(name==="quolab.connectors.test_ai"){
  const connectorId=str(a.connector_id,"connector_id",80,true)!;
  const {data:connector,error:connectorError}=await db.from("nexus_user_api_connections")
   .select("id,user_id,service_kind,provider,model,auth_type,enabled,secret_ref")
   .eq("id",connectorId).eq("user_id",userId).maybeSingle();
  if(connectorError||!connector)throw new Error("connector_not_found_or_not_owned");
  if(connector.service_kind!=="ai")throw new Error("ai_connector_required");
  if(!connector.enabled)throw new Error("connector_disabled");
  if(!connector.secret_ref)throw new Error("connector_secret_not_configured");
  const endpoints:Record<string,string>={
   openai:"https://api.openai.com/v1/models",
   deepseek:"https://api.deepseek.com/models",
   groq:"https://api.groq.com/openai/v1/models",
   cerebras:"https://api.cerebras.ai/v1/models",
   mistral:"https://api.mistral.ai/v1/models",
   openrouter:"https://openrouter.ai/api/v1/models"
  };
  const provider=String(connector.provider||"");
  const endpoint=endpoints[provider];
  if(!endpoint)throw new Error("provider_health_check_not_supported");
  const privileged=adminDb();
  const {data:secretData,error:secretError}=await privileged.rpc("nexus_get_connector_secret",{p_connector_id:connectorId,p_owner_id:userId});
  if(secretError||typeof secretData!=="string"||!secretData)throw new Error("connector_secret_unavailable");
  let credential:any;
  try{credential=JSON.parse(secretData);}catch(_){credential={token:secretData};}
  const apiToken=typeof credential?.token==="string"?credential.token:"";
  if(!apiToken)throw new Error("connector_secret_invalid");
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);const started=Date.now();
  try{
   const response=await fetch(endpoint,{method:"GET",headers:{Authorization:"Bearer "+apiToken,Accept:"application/json"},signal:controller.signal});
   let payload:any={};try{payload=await response.json();}catch(_){}
   const elapsed=Date.now()-started;
   await audit(db,userId,null,"external_ai","connector.test_ai",{connector_id:connectorId,provider,status_code:response.status,response_ms:elapsed});
   return toolResult({ok:response.ok,connector_id:connectorId,provider,status_code:response.status,response_ms:elapsed,model_count:Array.isArray(payload.data)?payload.data.length:null,credential_exposed:false});
  }catch(e){throw new Error(e instanceof Error?e.message:"provider_health_check_failed");}
  finally{clearTimeout(timeout);}
 }
 if(name==="quolab.connectors.list"){
  const kind=str(a.service_kind,"service_kind",20);
  let query=db.from("nexus_user_api_connections").select("id,service_kind,provider,endpoint_url,model,auth_type,display_name,enabled,secret_ref,created_at,updated_at").eq("user_id",userId).order("created_at",{ascending:false}).limit(100);
  if(kind)query=query.eq("service_kind",kind);
  const {data,error:e}=await query;if(e)throw new Error("connector_list_failed");
  return toolResult((data||[]).map((item:any)=>({id:item.id,service_kind:item.service_kind,provider:item.provider,endpoint:safeEndpoint(item.endpoint_url),model:item.model,auth_type:item.auth_type,display_name:item.display_name,enabled:item.enabled,secret_available:Boolean(item.secret_ref),credentials_exposed:false,created_at:item.created_at,updated_at:item.updated_at})));
 }
 if(name==="quolab.workspace.create"){
  const title=str(a.name,"name",160,true)!;const description=str(a.description,"description",4000)||"";
  const {data,error:e}=await db.from("nexus_agent_workspaces").insert({owner_id:userId,name:title,description}).select("id,name,description,status,created_at,updated_at").single();
  if(e||!data)throw new Error("workspace_create_failed");await audit(db,userId,null,"external_ai","workspace.create",{workspace_id:data.id});return toolResult(data);
 }
 if(name==="quolab.workspace.list"){
  const {data,error:e}=await db.from("nexus_agent_workspaces").select("id,name,description,status,created_at,updated_at").eq("owner_id",userId).order("updated_at",{ascending:false}).limit(100);
  if(e)throw new Error("workspace_list_failed");return toolResult(data||[]);
 }
 if(name==="quolab.workspace.artifacts.list"){
  const workspaceId=str(a.workspace_id,"workspace_id",80,true)!;const limit=Math.min(Math.max(Number(a.limit)||50,1),100);
  const {data,error:e}=await db.from("nexus_agent_artifacts").select("id,workspace_id,artifact_type,module_id,title,status,version,created_by_agent,updated_by_agent,created_at,updated_at").eq("workspace_id",workspaceId).order("updated_at",{ascending:false}).limit(limit);
  if(e)throw new Error("workspace_artifacts_list_failed");return toolResult(data||[]);
 }
 if(name==="quolab.workspace.artifact.create"){
  const workspaceId=str(a.workspace_id,"workspace_id",80,true)!;const type=str(a.artifact_type,"artifact_type",40,true)!;const moduleId=str(a.module_id,"module_id",60,true)!;
  const title=str(a.title,"title",200,true)!;const payload=obj(a.payload);const storagePath=str(a.storage_path,"storage_path",500)||"";const agent=str(a.agent,"agent",80)||"external_ai";
  if(storagePath&&(storagePath.startsWith("/")||storagePath.includes("..")||/^https?:/i.test(storagePath)))throw new Error("invalid_storage_path");
  const {data:workspace,error:we}=await db.from("nexus_agent_workspaces").select("id").eq("id",workspaceId).eq("owner_id",userId).maybeSingle();if(we||!workspace)throw new Error("workspace_not_found_or_not_owned");
  const {data,error:e}=await db.from("nexus_agent_artifacts").insert({workspace_id:workspaceId,owner_id:userId,artifact_type:type,module_id:moduleId,title,payload,storage_path:storagePath,created_by_agent:agent,updated_by_agent:agent}).select("id,workspace_id,artifact_type,module_id,title,status,version,created_at,updated_at").single();
  if(e||!data)throw new Error("workspace_artifact_create_failed");await audit(db,userId,null,agent,"workspace.artifact.create",{artifact_id:data.id,workspace_id:workspaceId,type});return toolResult(data);
 }
 if(name==="quolab.workspace.artifact.get"){
  const id=str(a.artifact_id,"artifact_id",80,true)!;const {data,error:e}=await db.from("nexus_agent_artifacts").select("id,workspace_id,owner_id,artifact_type,module_id,title,payload,storage_path,status,version,created_by_agent,updated_by_agent,created_at,updated_at").eq("id",id).maybeSingle();
  if(e||!data)throw new Error("artifact_not_found_or_not_shared");await audit(db,userId,null,"external_ai","workspace.artifact.get",{artifact_id:id});return toolResult(data);
 }
 if(name==="quolab.workspace.artifact.update"){
  const id=str(a.artifact_id,"artifact_id",80,true)!;const agent=str(a.agent,"agent",80)||"external_ai";const patch:Record<string,unknown>={updated_by_agent:agent,updated_at:new Date().toISOString()};
  const title=str(a.title,"title",200);if(title!==undefined)patch.title=title;if(a.payload!==undefined)patch.payload=obj(a.payload);
  const storagePath=str(a.storage_path,"storage_path",500);if(storagePath!==undefined){if(storagePath&&(storagePath.startsWith("/")||storagePath.includes("..")||/^https?:/i.test(storagePath)))throw new Error("invalid_storage_path");patch.storage_path=storagePath;}
  const {data,error:e}=await db.from("nexus_agent_artifacts").update(patch).eq("id",id).select("id,workspace_id,artifact_type,module_id,title,status,version,updated_at").maybeSingle();
  if(e||!data)throw new Error("artifact_update_failed_or_write_not_allowed");await audit(db,userId,null,agent,"workspace.artifact.update",{artifact_id:id,fields:Object.keys(patch)});return toolResult(data);
 }
 if(name==="quolab.oauth.clients.list"){
  const {data,error}=await db.from("nexus_oauth_client_permissions").select("client_id,client_name,redirect_uri,permissions,created_at,updated_at,revoked_at").eq("owner_id",userId).order("created_at",{ascending:false});
  if(error)throw new Error("oauth_client_permissions_list_failed");
  return toolResult({clients:data||[]});
 }
 if(name==="quolab.oauth.clients.set_permissions"){
  if(clientId!==null)throw new Error("first_party_session_required");
  const target=str(a.client_id,"client_id",128,true)!;
  const permissions=Array.isArray(a.permissions)?Array.from(new Set(a.permissions)):[]; 
  if(!permissions.includes("read")||permissions.length<1||permissions.length>6||permissions.some((p:unknown)=>!["read","write","execute","connectors","share","operator"].includes(String(p))))throw new Error("invalid_oauth_client_permissions");
  const {data,error}=await db.rpc("nexus_set_oauth_client_permissions",{p_client_id:target,p_client_name:str(a.client_name,"client_name",160)||"External AI",p_redirect_uri:str(a.redirect_uri,"redirect_uri",500)||"",p_permissions:permissions});
  if(error||!data?.ok)throw new Error("oauth_client_permissions_update_failed");
  return toolResult(data);
 }
 if(name==="quolab.oauth.clients.revoke"){
  if(clientId!==null)throw new Error("first_party_session_required");
  const target=str(a.client_id,"client_id",128,true)!;
  const {data,error}=await db.rpc("nexus_revoke_oauth_client_permissions",{p_client_id:target});
  if(error||data!==true)throw new Error("oauth_client_permissions_revoke_failed");
  return toolResult({revoked:true,client_id:target});
 }
 if(name==="quolab.workspace.share.propose"){
  const artifactId=str(a.artifact_id,"artifact_id",80,true)!;const grantee=str(a.grantee_user_id,"grantee_user_id",80,true)!;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(grantee)||grantee===userId)throw new Error("invalid_share_recipient");
  const permissions=Array.isArray(a.permissions)?a.permissions:["read"];if(!permissions.length||permissions.some((p:unknown)=>p!=="read"&&p!=="write"&&p!=="execute"))throw new Error("invalid_share_permissions");
  const reason=str(a.reason,"reason",2000)||"";const {data:artifact,error:ae}=await db.from("nexus_agent_artifacts").select("id").eq("id",artifactId).eq("owner_id",userId).maybeSingle();if(ae||!artifact)throw new Error("artifact_not_found_or_not_owned");
  const {data,error:e}=await db.from("nexus_agent_share_proposals").insert({owner_id:userId,artifact_id:artifactId,grantee_user_id:grantee,permissions:Array.from(new Set(permissions)),reason}).select("id,artifact_id,grantee_user_id,permissions,reason,status,created_at").single();
  if(e||!data)throw new Error("share_proposal_create_failed");await audit(db,userId,null,"external_ai","workspace.share.propose",{proposal_id:data.id,artifact_id:artifactId});return toolResult({...data,access_granted:false,recipient_approval_required:true});
 }
 if(name==="quolab.workspace.share.proposals.list"){
  const status=str(a.status,"status",20);let query=db.from("nexus_agent_share_proposals").select("id,owner_id,artifact_id,grantee_user_id,permissions,reason,status,created_at,reviewed_at").or("owner_id.eq."+userId+",grantee_user_id.eq."+userId).order("created_at",{ascending:false}).limit(100);
  if(status)query=query.eq("status",status);const {data,error:e}=await query;if(e)throw new Error("share_proposals_list_failed");return toolResult(data||[]);
 }
 if(name==="quolab.workspace.share.respond"){
  const proposalId=str(a.proposal_id,"proposal_id",80,true)!;const decision=str(a.decision,"decision",12,true)!;
  const rpc=decision==="approve"?"nexus_approve_agent_share":decision==="reject"?"nexus_reject_agent_share":decision==="cancel"?"nexus_cancel_agent_share":"";
  if(!rpc)throw new Error("invalid_share_decision");
  const {data,error:e}=await db.rpc(rpc,{p_proposal_id:proposalId});
  if(e)throw new Error("share_decision_denied_or_failed");
  await audit(db,userId,null,"external_ai","workspace.share."+decision,{proposal_id:proposalId});
  return toolResult({proposal_id:proposalId,decision,share_id:decision==="approve"?data:null,access_granted:decision==="approve"});
 }
 if(name==="quolab.resources.status"){
  const {data,error:e}=await db.from("nexus_user_api_connections").select("service_kind,enabled").eq("user_id",userId);
  if(e)throw new Error("resource_status_failed");
  const counts:Record<string,{configured:number;enabled:number;live_tested:number}>={};
  for(const item of data||[]){const k=String(item.service_kind);counts[k]??={configured:0,enabled:0,live_tested:0};counts[k].configured++;if(item.enabled)counts[k].enabled++;}
  return toolResult({resources:counts,meaning:"configured/enabled reflect saved settings only; live_tested remains zero until provider-specific health tests are implemented."});
 }
 if(name==="quolab.connectors.proposals.list"){
  const status=str(a.status,"status",20);let query=db.from("nexus_connector_assignment_proposals").select("id,connector_id,module_id,resource_kind,reason,status,proposed_by,created_at,updated_at").eq("user_id",userId).order("created_at",{ascending:false}).limit(100);
  if(status)query=query.eq("status",status);const {data,error:e}=await query;if(e)throw new Error("connector_proposals_list_failed");return toolResult(data||[]);
 }
 if(name==="quolab.connectors.propose_assignment"){
  const connectorId=str(a.connector_id,"connector_id",80,true)!;const moduleId=str(a.module_id,"module_id",60,true)!;
  const kind=str(a.resource_kind,"resource_kind",20,true)!;const reason=str(a.reason,"reason",2000)||"";const agent=str(a.agent,"agent",80)||"external_ai";
  const {data:connector,error:ce}=await db.from("nexus_user_api_connections").select("id,service_kind,enabled").eq("id",connectorId).eq("user_id",userId).maybeSingle();
  if(ce||!connector)throw new Error("connector_not_found_or_not_owned");if(connector.service_kind!==kind)throw new Error("connector_resource_kind_mismatch");
  const {data,error:e}=await db.from("nexus_connector_assignment_proposals").insert({user_id:userId,connector_id:connectorId,module_id:moduleId,resource_kind:kind,reason,proposed_by:agent}).select("id,connector_id,module_id,resource_kind,reason,status,created_at").single();
  if(e||!data)throw new Error("connector_assignment_proposal_failed");
  await audit(db,userId,null,agent,"connector.propose_assignment",{proposal_id:data.id,module_id:moduleId,resource_kind:kind});
  return toolResult({...data,applied:false,requires_user_approval:true});
 }
 if(name==="quolab.puzzle.list_pending_submissions"){
  const elevated=await requireFirstPartyAdmin(clientId,userId);
  const limit=Math.max(1,Math.min(100,Number(a.limit)||20));
  const {data,error:e}=await elevated.from("quantum_pending_apps").select("id,name,title,description,tags,status,created_by,submitted_by,submitted_at,updated_at").eq("status","pending").order("submitted_at",{ascending:true}).limit(limit);
  if(e)throw new Error("pending_submission_list_failed");
  await audit(db,userId,null,"first_party_admin","puzzle.list_pending_submissions",{count:data?.length||0});
  return toolResult({submissions:data||[],limit});
 }
 if(name==="quolab.puzzle.get_pending_submission"){
  const elevated=await requireFirstPartyAdmin(clientId,userId);
  const id=str(a.app_id,"app_id",160,true)!;
  const {data,error:e}=await elevated.from("quantum_pending_apps").select("*").eq("id",id).eq("status","pending").maybeSingle();
  if(e||!data)throw new Error("pending_submission_not_found");
  await audit(db,userId,id,"first_party_admin","puzzle.get_pending_submission");
  return toolResult({...data,server_url:safeEndpoint(data.server_url||"")});
 }
 if(name==="quolab.puzzle.review_submission"){
  const elevated=await requireFirstPartyAdmin(clientId,userId);
  const id=str(a.app_id,"app_id",160,true)!;
  const decision=str(a.decision,"decision",16,true)!;
  if(!["approve","reject"].includes(decision))throw new Error("invalid_review_decision");
  const {data:pending,error:pendingError}=await elevated.from("quantum_pending_apps").select("*").eq("id",id).eq("status","pending").maybeSingle();
  if(pendingError||!pending)throw new Error("pending_submission_not_found");
  const reason=str(a.reason,"reason",2000)||"";
  if(decision==="approve"){
   const {data:existing,error:existingError}=await elevated.from("quantum_published_apps").select("version,created_at,created_by").eq("id",id).maybeSingle();
   if(pending.server_url&&!safeEndpoint(pending.server_url))throw new Error("unsafe_pending_server_url");
   if(existingError)throw new Error("published_version_lookup_failed");
   const now=new Date().toISOString();
   const row={id:pending.id,name:pending.name,title:pending.title,description:pending.description||"",tags:pending.tags||"",duration:Number.isInteger(pending.duration)?pending.duration:8,python_code:pending.python_code||"",html_code:pending.html_code||"",server_url:safeEndpoint(pending.server_url||""),created_by:existing?.created_by||pending.created_by||pending.submitted_by,published_by:userId,published_at:now,version:(existing?.version||0)+1,is_active:true,created_at:existing?.created_at||pending.created_at||now,updated_at:now};
   const {data:published,error:publishError}=await elevated.from("quantum_published_apps").upsert(row,{onConflict:"id"}).select("id,title,version,published_at,is_active").single();
   if(publishError||!published)throw new Error("puzzle_publish_failed");
   const {error:statusError}=await elevated.from("quantum_pending_apps").update({status:"approved",updated_at:now}).eq("id",id).eq("status","pending");
   if(statusError)throw new Error("submission_review_status_update_failed");
   await elevated.from("quantum_app_drafts").update({status:"ready",updated_at:now}).eq("id",id);
   await audit(db,userId,id,"first_party_admin","puzzle.approve_submission",{reason,version:row.version});
   return toolResult({decision:"approved",published,reason});
  }
  const now=new Date().toISOString();
  const {error:rejectError}=await elevated.from("quantum_pending_apps").update({status:"rejected",updated_at:now}).eq("id",id).eq("status","pending");
  if(rejectError)throw new Error("submission_review_status_update_failed");
  await elevated.from("quantum_app_drafts").update({status:"draft",updated_at:now}).eq("id",id);
  await audit(db,userId,id,"first_party_admin","puzzle.reject_submission",{reason});
  return toolResult({decision:"rejected",app_id:id,reason});
 }
 if(name==="quolab.puzzle.list_published_apps"){
  const q=str(a.query,"query",120)||"";const limit=Math.min(Math.max(Number(a.limit)||30,1),50);
  let query=db.from("quantum_published_apps").select("id,name,title,description,tags,duration,version,published_at,is_active").eq("is_active",true).order("published_at",{ascending:false}).limit(limit);
  if(q)query=query.ilike("title","%"+q+"%");
  const {data,error:e}=await query;if(e)throw new Error("published_apps_list_failed");return toolResult(data||[]);
 }
 if(name==="quolab.puzzle.get_published_app"){
  const id=str(a.app_id,"app_id",160,true)!;
  const {data,error:e}=await db.from("quantum_published_apps").select("id,name,title,description,tags,duration,python_code,html_code,server_url,version,published_at,is_active").eq("id",id).eq("is_active",true).maybeSingle();
  if(e||!data)throw new Error("published_app_not_found");return toolResult({...data,server_url:safeEndpoint(data.server_url)});
 }
 if(name==="quolab.puzzle.run_published_app"){
  const id=str(a.app_id,"app_id",160,true)!;
  const {data:app,error:e}=await db.from("quantum_published_apps").select("id,title,python_code,version,is_active").eq("id",id).eq("is_active",true).maybeSingle();
  if(e||!app)throw new Error("published_app_not_found");
  const code=str(app.python_code,"published_python_code",20000,true)!;
  const requestId=str(a.request_id,"request_id",80)||crypto.randomUUID();
  const executed=await callTool("quolab.runtime.execute_python",{code,request_id:requestId,agent:"quantum_puzzle"},db,userId,accessToken,clientPermissions,clientId,callerType);
  if((executed as any).isError)throw new Error("published_app_execution_failed");
  const execution=(executed as any).structuredContent?.data?.execution;
  if(!execution)throw new Error("published_app_missing_execution_receipt");
  await audit(db,userId,null,"quantum_puzzle","puzzle.run_published_app",{app_id:id,version:app.version,request_id:requestId,success:execution.success===true});
  return toolResult({app_id:id,title:app.title,version:app.version,request_id:requestId,execution,public_app_unchanged:true});
 }
 if(name==="quolab.projects.search_resources"){
  const q=str(a.query,"query",120)||"";const kind=str(a.kind,"kind",10);const limit=Math.min(Math.max(Number(a.limit)||30,1),50);
  let query=db.from("repo_items").select("id,kind,slug,title,description,tags,cell_count,est_minutes,author_name,file_url,version,created_at").order("updated_at",{ascending:false}).limit(limit);
  if(kind)query=query.eq("kind",kind);if(q)query=query.ilike("title","%"+q+"%");
  const {data,error:e}=await query;if(e)throw new Error("project_resource_search_failed");return toolResult(data||[]);
 }
 if(name==="quolab.agent.activity.list"){
  const artifact=str(a.artifact_id,"artifact_id",80);const limit=Math.min(Math.max(Number(a.limit)||30,1),100);
  let query=db.from("nexus_agent_activity").select("id,artifact_id,actor_type,actor_id,action,status,details,created_at").eq("owner_id",userId).order("created_at",{ascending:false}).limit(limit);
  if(artifact)query=query.eq("artifact_id",artifact);const {data,error:e}=await query;if(e)throw new Error("agent_activity_list_failed");return toolResult(data||[]);
 }
 if(name==="quolab.app.create_draft"){
  const nameValue=str(a.name,"name",160,true)!;const agent=str(a.agent,"agent",80)||"external_ai";
  const py=str(a.python_code,"python_code",500000)||"";const html=str(a.html_code,"html_code",500000)||"";
  const description=str(a.description,"description",4000)||"";const server=str(a.server_url,"server_url",2000)||"";
  if(server&&!safeEndpoint(server))throw new Error("server_url_must_be_https_without_embedded_credentials_or_query");
  const manifest=obj(a.manifest);
  const {data,error:e}=await db.from("quantum_app_drafts").insert({owner_id:userId,name:nameValue,description,python_code:py,html_code:html,server_url:server,nexus_slot:str(a.nexus_slot,"nexus_slot",20)||"cpu",nexus_connector_id:str(a.nexus_connector_id,"nexus_connector_id",160)||"",manifest,created_by_agent:agent,updated_by_agent:agent}).select("id,name,description,version,status,created_at,updated_at").single();
  if(e||!data)throw new Error("draft_create_failed");
  await audit(db,userId,data.id,agent,"app.create_draft",{name:nameValue});
  const editorUrl=await createEditorLink(userId,data.id);
  return toolResult({...data,editor_url:editorUrl,published:false,editor_link_expires_in_seconds:86400});
 }
 if(name==="quolab.app.get_draft"){
  const id=str(a.app_id,"app_id",80,true)!;const {data,error:e}=await db.from("quantum_app_drafts").select("id,name,description,python_code,html_code,server_url,nexus_slot,nexus_connector_id,manifest,status,version,created_by_agent,updated_by_agent,created_at,updated_at").eq("id",id).maybeSingle();
  if(e||!data)throw new Error("draft_not_found_or_not_owned");await audit(db,userId,id,"external_ai","app.get_draft");return toolResult({...data,server_url:safeEndpoint(data.server_url)});
 }
 if(name==="quolab.app.update_draft"){
  const id=str(a.app_id,"app_id",80,true)!;const agent=str(a.agent,"agent",80)||"external_ai";
  const elevated=adminDb();
  const {data:current,error:currentError}=await elevated.from("quantum_app_drafts").select("version,owner_id").eq("id",id).maybeSingle();
  if(currentError||!current||current.owner_id!==userId)throw new Error("draft_update_failed_or_not_owned");
  if(a.expected_version!==undefined&&Number(a.expected_version)!==current.version)throw new Error("draft_version_conflict");
  const patch:Record<string,unknown>={updated_by_agent:agent,updated_at:new Date().toISOString(),version:current.version+1,status:"draft"};
  for(const [k,max] of [["name",160],["description",4000],["python_code",500000],["html_code",500000],["server_url",2000],["nexus_connector_id",160]] as const){const v=str(a[k],k,max);if(v!==undefined)patch[k]=v;}
  if(patch.server_url&&!safeEndpoint(String(patch.server_url)))throw new Error("server_url_must_be_https_without_embedded_credentials_or_query");
  if(a.manifest!==undefined)patch.manifest=obj(a.manifest);if(a.nexus_slot!==undefined){const slot=str(a.nexus_slot,"nexus_slot",20,true)!;if(!["cpu","qpu","storage"].includes(slot))throw new Error("invalid_nexus_slot");patch.nexus_slot=slot;}
  const {data,error:e}=await elevated.from("quantum_app_drafts").update(patch).eq("id",id).eq("owner_id",userId).eq("version",current.version).select("id,name,description,version,status,updated_at").maybeSingle();
  if(e||!data)throw new Error("draft_update_failed_or_version_conflict");await audit(db,userId,id,agent,"app.update_draft",{fields:Object.keys(patch)});return toolResult(data);
 }
 if(name==="quolab.app.test_draft"){
  const id=str(a.app_id,"app_id",80,true)!;
  const {data:draft,error:e}=await db.from("quantum_app_drafts").select("id,name,python_code,version,status").eq("id",id).eq("owner_id",userId).maybeSingle();
  if(e||!draft)throw new Error("draft_not_found_or_not_owned");
  const code=str(draft.python_code,"draft_python_code",20000,true)!;
  const requestId=str(a.request_id,"request_id",80)||crypto.randomUUID();
  const executed=await callTool("quolab.runtime.execute_python",{code,request_id:requestId,agent:"quantum_app_studio"},db,userId,accessToken,clientPermissions,clientId,callerType);
  if((executed as any).isError)throw new Error("draft_python_test_failed");
  const execution=(executed as any).structuredContent?.data?.execution;
  if(!execution)throw new Error("draft_test_missing_execution_receipt");
  let ready=false;
  if(execution.success===true){
   const {data:updated,error:updateError}=await adminDb().from("quantum_app_drafts").update({status:"ready",updated_at:new Date().toISOString()}).eq("id",id).eq("owner_id",userId).eq("version",draft.version).select("id,version,status").maybeSingle();
   if(updateError||!updated)throw new Error("draft_changed_during_test");
   ready=true;
  }
  await audit(db,userId,id,"quantum_app_studio","app.test_draft",{request_id:requestId,success:execution.success===true,version:draft.version});
  return toolResult({app_id:id,name:draft.name,version:draft.version,request_id:requestId,execution,status:ready?"ready":draft.status,ready_for_submission:ready,published:false});
 }
 if(name==="quolab.app.submit_draft"){
  if(env("QUOLAB_APP_DRAFT_WORKFLOW_GUARD")!=="true")throw new Error("app_draft_workflow_guard_not_configured");
  const id=str(a.app_id,"app_id",80,true)!;const agent=str(a.agent,"agent",80)||"external_ai";
  const {data:draft,error:draftError}=await db.from("quantum_app_drafts").select("id,owner_id,name,description,python_code,html_code,server_url,manifest,status,version,created_at").eq("id",id).eq("owner_id",userId).maybeSingle();
  if(draftError||!draft)throw new Error("draft_not_found_or_not_owned");
  if(draft.status!=="ready")throw new Error("draft_must_pass_successful_test_before_submission");
  const elevated=adminDb();
  const {data:existing,error:existingError}=await elevated.from("quantum_pending_apps").select("id,submitted_by,status").eq("id",id).maybeSingle();
  if(existingError)throw new Error("submission_lookup_failed");
  if(existing&&existing.submitted_by!==userId)throw new Error("submission_id_conflict");
  const manifest=obj(draft.manifest||{});
  const tags=Array.isArray(manifest.tags)?manifest.tags.map(x=>String(x).slice(0,40)).slice(0,20).join(", "):String(manifest.tags||"").slice(0,1000);
  const duration=Number(manifest.duration||8);
  if(!Number.isInteger(duration)||duration<1||duration>120)throw new Error("invalid_app_duration");
  const now=new Date().toISOString();
  const row={id,name:draft.name,title:draft.name,description:draft.description||"",tags,duration,python_code:draft.python_code||"",html_code:draft.html_code||"",server_url:safeEndpoint(draft.server_url||""),created_by:userId,status:"pending",submitted_by:userId,submitted_at:now,updated_at:now};
  let result;
  if(existing){const {data,error:e}=await elevated.from("quantum_pending_apps").update(row).eq("id",id).eq("submitted_by",userId).select("id,name,title,status,submitted_at").single();if(e||!data)throw new Error("submission_update_failed");result=data;}
  else{const {data,error:e}=await elevated.from("quantum_pending_apps").insert(row).select("id,name,title,status,submitted_at").single();if(e||!data)throw new Error("submission_create_failed");result=data;}
  await audit(db,userId,id,agent,"app.submit_draft",{version:draft.version});
  return toolResult({...result,approval_required:true,published:false});
 }
 if(name==="quolab.app.get_submission"){
  const id=str(a.app_id,"app_id",80,true)!;
  const elevated=adminDb();
  const {data,error:e}=await elevated.from("quantum_pending_apps").select("id,name,title,description,status,submitted_by,submitted_at,updated_at").eq("id",id).maybeSingle();
  if(e||!data||data.submitted_by!==userId)throw new Error("submission_not_found_or_not_owned");
  await audit(db,userId,id,"external_ai","app.get_submission");
  return toolResult(data);
 }
 if(name==="quolab.app.get_open_url"){
  const id=str(a.app_id,"app_id",80,true)!;const {data,error:e}=await db.from("quantum_app_drafts").select("id,name").eq("id",id).maybeSingle();
  if(e||!data)throw new Error("draft_not_found_or_not_owned");
  const editorUrl=await createEditorLink(userId,data.id);
  return toolResult({app_id:data.id,name:data.name,editor_url:editorUrl,published:false,editor_link_expires_in_seconds:86400});
 }
 throw new Error("unknown_tool");
}
async function routeRest(req:Request,url:URL,db:any,userId:string,accessToken:string,clientPermissions:Set<string>,clientId:string|null,callerType:"internal_qnexusai"|"external_ai"):Promise<Response>{
 const path=url.pathname.slice(url.pathname.indexOf("/api/v1/")+8);const method=req.method.toUpperCase();let name="";let args:Record<string,unknown>={};
 const q=url.searchParams;
 if(method==="POST"&&path==="circuit-researcher/import-code"){name="quolab.circuit_researcher.import_code";}
 else if(method==="POST"&&path==="circuit-researcher/prepare"){name="quolab.circuit_researcher.prepare";}
 else if(method==="GET"&&path==="operator/status"){name="quolab.operator.status";}
 else if(method==="POST"&&path==="operator/plan"){name="quolab.operator.plan";}
 else if(method==="GET"&&path==="ecosystem"){name="quolab.ecosystem.describe";}
 else if(method==="GET"&&path==="resources"){name="quolab.resources.list";}
 else if(method==="GET"&&path==="runtime/status"){name="quolab.runtime.status";}
 else if(method==="POST"&&path==="runtime/execute"){name="quolab.runtime.execute_python";}
 else if(method==="GET"&&path==="resources/status"){name="quolab.resources.status";}
 else if(method==="GET"&&path==="connectors"){name="quolab.connectors.list";if(q.get("service_kind"))args.service_kind=q.get("service_kind");}
 else if(method==="POST"&&/^connectors\/[0-9a-f-]{36}\/test-ai$/i.test(path)){name="quolab.connectors.test_ai";args.connector_id=path.split("/")[1];}
 else if(method==="GET"&&path==="connectors/assignment-proposals"){name="quolab.connectors.proposals.list";if(q.get("status"))args.status=q.get("status");}
 else if(method==="POST"&&path==="connectors/assignment-proposals"){name="quolab.connectors.propose_assignment";}
 else if(method==="GET"&&path==="puzzle/submissions"){name="quolab.puzzle.list_pending_submissions";if(q.get("limit"))args.limit=Number(q.get("limit"));}
 else if(method==="GET"&&/^puzzle\/submissions\/[^/]+$/i.test(path)){name="quolab.puzzle.get_pending_submission";args.app_id=decodeURIComponent(path.split("/")[2]);}
 else if(method==="POST"&&/^puzzle\/submissions\/[^/]+\/review$/i.test(path)){name="quolab.puzzle.review_submission";args.app_id=decodeURIComponent(path.split("/")[2]);}
 else if(method==="GET"&&path==="puzzle/apps"){name="quolab.puzzle.list_published_apps";if(q.get("query"))args.query=q.get("query");if(q.get("limit"))args.limit=Number(q.get("limit"));}
 else if(method==="GET"&&path.startsWith("puzzle/apps/")){name="quolab.puzzle.get_published_app";args.app_id=decodeURIComponent(path.slice("puzzle/apps/".length));}
 else if(method==="POST"&&path==="quantum/circuits"){name="quolab.quantum.circuit.create";}
 else if(method==="GET"&&/^quantum\/circuits\/[0-9a-f-]{36}$/i.test(path)){name="quolab.quantum.circuit.get";args.artifact_id=path.split("/")[2];}
 else if(method==="PATCH"&&/^quantum\/circuits\/[0-9a-f-]{36}$/i.test(path)){name="quolab.quantum.circuit.update";args.artifact_id=path.split("/")[2];}
 else if(method==="POST"&&/^quantum\/circuits\/[0-9a-f-]{36}\/run$/i.test(path)){name="quolab.quantum.circuit.run";args.artifact_id=path.split("/")[2];}
 else if(method==="POST"&&path==="quantum/notebooks"){name="quolab.quantum.notebook.create";}
 else if(method==="GET"&&/^quantum\/notebooks\/[0-9a-f-]{36}$/i.test(path)){name="quolab.quantum.notebook.get";args.artifact_id=path.split("/")[2];}
 else if(method==="PATCH"&&/^quantum\/notebooks\/[0-9a-f-]{36}$/i.test(path)){name="quolab.quantum.notebook.update";args.artifact_id=path.split("/")[2];}
 else if(method==="POST"&&/^quantum\/notebooks\/[0-9a-f-]{36}\/cells\/[A-Za-z0-9_-]{1,80}\/execute$/i.test(path)){name="quolab.quantum.notebook.execute_cell";args.artifact_id=path.split("/")[2];args.cell_id=decodeURIComponent(path.split("/")[4]);}
 else if(method==="POST"&&/^puzzle\/apps\/[^/]+\/run$/i.test(path)){name="quolab.puzzle.run_published_app";args.app_id=decodeURIComponent(path.split("/")[2]);}
 else if(method==="POST"&&/^apps\/drafts\/[0-9a-f-]{36}\/submit$/i.test(path)){name="quolab.app.submit_draft";args.app_id=path.split("/")[2];}
 else if(method==="GET"&&/^apps\/drafts\/[0-9a-f-]{36}\/submission$/i.test(path)){name="quolab.app.get_submission";args.app_id=path.split("/")[2];}
 else if(method==="POST"&&/^apps\/drafts\/[0-9a-f-]{36}\/test$/i.test(path)){name="quolab.app.test_draft";args.app_id=path.split("/")[2];}
 else if(method==="GET"&&path==="projects/resources"){name="quolab.projects.search_resources";if(q.get("query"))args.query=q.get("query");if(q.get("kind"))args.kind=q.get("kind");if(q.get("limit"))args.limit=Number(q.get("limit"));}
 else if(method==="GET"&&path==="activity"){name="quolab.agent.activity.list";if(q.get("artifact_id"))args.artifact_id=q.get("artifact_id");if(q.get("limit"))args.limit=Number(q.get("limit"));}
 else if(method==="GET"&&path==="workspaces"){name="quolab.workspace.list";}
 else if(method==="POST"&&path==="workspaces"){name="quolab.workspace.create";}
 else if(method==="GET"&&/^workspaces\/[0-9a-f-]{36}\/artifacts$/i.test(path)){name="quolab.workspace.artifacts.list";args.workspace_id=path.split("/")[1];if(q.get("limit"))args.limit=Number(q.get("limit"));}
 else if(method==="POST"&&/^workspaces\/[0-9a-f-]{36}\/artifacts$/i.test(path)){name="quolab.workspace.artifact.create";args.workspace_id=path.split("/")[1];}
 else if((method==="GET"||method==="PATCH")&&/^artifacts\/[0-9a-f-]{36}$/i.test(path)){args.artifact_id=path.split("/")[1];name=method==="GET"?"quolab.workspace.artifact.get":"quolab.workspace.artifact.update";}
 else if(method==="POST"&&/^artifacts\/[0-9a-f-]{36}\/share-proposals$/i.test(path)){name="quolab.workspace.share.propose";args.artifact_id=path.split("/")[1];}
 else if(method==="GET"&&path==="share-proposals"){name="quolab.workspace.share.proposals.list";if(q.get("status"))args.status=q.get("status");}
 else if(method==="POST"&&/^share-proposals\/[0-9a-f-]{36}\/decision$/i.test(path)){name="quolab.workspace.share.respond";args.proposal_id=path.split("/")[1];}
 else if(method==="POST"&&path==="apps/drafts"){name="quolab.app.create_draft";}
 else if((method==="GET"||method==="PATCH")&&/^apps\/drafts\/[0-9a-f-]{36}$/i.test(path)){const id=path.split("/")[2];args.app_id=id;name=method==="GET"?"quolab.app.get_draft":"quolab.app.update_draft";}
 else if(method==="POST"&&/^apps\/drafts\/[0-9a-f-]{36}\/open-url$/i.test(path)){name="quolab.app.get_open_url";args.app_id=path.split("/")[2];}
 else return reply(404,{error:"route_not_found"},req.headers.get("origin"));
 if(method==="POST"||method==="PATCH"){try{const raw=await body(req);const parsed=raw?JSON.parse(raw):{};if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return reply(400,{error:"invalid_json_object"},req.headers.get("origin"));args={...parsed,...args};}catch(e){return reply(400,{error:e instanceof Error?e.message:"invalid_json"},req.headers.get("origin"));}}
 try{const result=await callTool(name,args,db,userId,accessToken,clientPermissions,clientId,callerType);if((result as any).isError)return reply(400,{error:"operation_failed",detail:(result as any).content?.[0]?.text||""},req.headers.get("origin"));return reply(200,(result as any).structuredContent?.data??result,req.headers.get("origin"));}
 catch(e){return reply(400,{error:"operation_failed",detail:e instanceof Error?e.message:"unknown_error"},req.headers.get("origin"));}
}
Deno.serve(async(req:Request):Promise<Response>=>{
 const origin=req.headers.get("origin");
 if(req.method==="OPTIONS")return origin&&!ALLOWED_ORIGINS.has(origin)?new Response(null,{status:403}):reply(204,null,origin);
 if(origin&&!ALLOWED_ORIGINS.has(origin))return reply(403,{error:"origin_not_allowed"},origin);
 if(new URL(req.url).pathname.endsWith("/draft-link"))return await handleDraftLink(req,origin);
 const requestUrl=new URL(req.url);
 const isRest=requestUrl.pathname.includes("/api/v1/");
 const metadataSuffix="/.well-known/oauth-protected-resource";
 const metadataRequest=requestUrl.pathname.endsWith(metadataSuffix);
 const supabaseUrl=env("SUPABASE_URL");
 const resourceUrl=trimTrailingSlashes(supabaseUrl)+"/functions/v1/quolab-nexus-mcp";
 const metadataUrl=resourceUrl+metadataSuffix;
 if(req.method==="GET"&&metadataRequest){
  if(!supabaseUrl)return reply(503,{error:"oauth_issuer_not_configured"},origin);
  return reply(200,{
   resource:resourceUrl,
   authorization_servers:[trimTrailingSlashes(supabaseUrl)+OAUTH_ISSUER_SUFFIX],
   bearer_methods_supported:["header"],
   resource_documentation:"https://github.com/laffitacamargof-create/quantum-computing-open-lab"
  },origin,{"Access-Control-Allow-Methods":"GET, OPTIONS"});
 }
 if(req.method==="GET"&&!isRest)return reply(405,{error:"post_required"},origin);
 if(req.method!=="POST"&&!(isRest&&(req.method==="GET"||req.method==="PATCH")))return reply(405,{error:"method_not_allowed"},origin);
 const auth=req.headers.get("authorization")||"";const token=auth.startsWith("Bearer ")?auth.slice(7):"";
 const challenge='Bearer resource_metadata="'+metadataUrl+'"';
 if(!token)return reply(401,{error:"bearer_token_required"},origin,{"WWW-Authenticate":challenge});
 const anon=env("SUPABASE_ANON_KEY")||env("SUPABASE_PUBLISHABLE_KEY");
 if(!supabaseUrl||!anon)return reply(503,{error:"mcp_backend_not_configured"},origin);
 const db=createClient(supabaseUrl,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:userError}=await db.auth.getUser(token);const user=userData?.user;
 if(userError||!user||user.is_anonymous===true)return reply(401,{error:"signed_in_user_required"},origin,{"WWW-Authenticate":challenge+', error="invalid_token"'});
 const {data:profile,error:profileError}=await db.from("nexus_user_profiles").select("account_status").eq("user_id",user.id).maybeSingle();
 if(profileError||!profile)return reply(403,{error:"secure_user_profile_required"},origin);
 if(profile.account_status!=="active")return reply(403,{error:"account_not_active"},origin);
 let clientAccess:{clientId:string|null;permissions:Set<string>;callerType:"internal_qnexusai"|"external_ai"};
 try{clientAccess=await resolveClientAccess(db,user.id);}catch(e){return reply(403,{error:e instanceof Error?e.message:"oauth_client_not_authorized"},origin);}
 if(limited(user.id))return reply(429,{error:"rate_limit_exceeded"},origin,{"Retry-After":"60"});
 if(isRest){if(clientAccess.callerType==="external_ai")return reply(403,{error:"external_rest_api_not_exposed",message:"External AI clients must use the curated standard MCP task interface."},origin);return await routeRest(req,requestUrl,db,user.id,token,clientAccess.permissions,clientAccess.clientId,clientAccess.callerType);}
 let msg:any;try{msg=JSON.parse(await body(req));}catch(e){return reply(400,{error:e instanceof Error?e.message:"invalid_json"},origin);}
 if(msg?.jsonrpc!=="2.0"||typeof msg.method!=="string")return reply(400,error(msg?.id,-32600,"Invalid JSON-RPC request"),origin);
 const headerVersion=req.headers.get("MCP-Protocol-Version");
 const metaVersion=msg.params?._meta?.["io.modelcontextprotocol/protocolVersion"];
 const legacyVersion=msg.method==="initialize"?msg.params?.protocolVersion:undefined;
 const protocolVersion=headerVersion||metaVersion||legacyVersion||"2025-03-26";
 if(!SUPPORTED_PROTOCOLS.includes(protocolVersion))return reply(400,error(msg.id,-32022,"Unsupported MCP protocol version",{supportedVersions:SUPPORTED_PROTOCOLS}),origin);
 const modernProtocol=protocolVersion===PROTOCOL_VERSION;
 if(modernProtocol){
  if(!headerVersion||headerVersion!==metaVersion)return reply(400,error(msg.id,-32020,"MCP-Protocol-Version header must match request _meta protocolVersion"),origin);
  if(req.headers.get("Mcp-Method")!==msg.method)return reply(400,error(msg.id,-32020,"Mcp-Method header must match JSON-RPC method"),origin);
  const expectedName=msg.method==="tools/call"?String(msg.params?.name||""):msg.method==="resources/read"?String(msg.params?.uri||""):"";
  if((msg.method==="tools/call"||msg.method==="resources/read")&&!expectedName)return reply(400,error(msg.id,-32020,"Mcp-Name source value is required"),origin);
  if(expectedName&&req.headers.get("Mcp-Name")!==expectedName)return reply(400,error(msg.id,-32020,"Mcp-Name header must match request name or URI"),origin);
  const clientCapabilities=msg.params?._meta?.["io.modelcontextprotocol/clientCapabilities"];
  if(!clientCapabilities||typeof clientCapabilities!=="object"||Array.isArray(clientCapabilities))return reply(400,error(msg.id,-32600,"Modern MCP requests require clientCapabilities metadata"),origin);
 }
 if(msg.method.startsWith("notifications/"))return reply(202,null,origin);
 if(msg.method==="server/discover"&&modernProtocol)return reply(200,result(msg.id,{
  resultType:"complete",supportedVersions:SUPPORTED_PROTOCOLS,
  capabilities:{tools:{},resources:{}},
  _meta:{"io.modelcontextprotocol/serverInfo":{name:"QuOLab Nexus MCP",version:"0.3.0"}},
  instructions:"QuOLab Nexus is an MCP server for any compatible AI client. OAuth-connected external clients receive a curated high-level task interface: quolab.nexus.capabilities, task.submit, task.get, task.message and task.cancel. The gateway resolves internal tools privately and uses the same shared operator endpoint as native QNexusAi. Task messages retain participant provenance; follow-up tasks can reference a parent task. Native browser actions remain in the authenticated browser bridge; this hosted MCP endpoint does not tunnel into a user browser tab. Execution results require review by the large reasoning model. Operator execution is currently synchronous within the gateway request; do not assume a background worker or resumable MCP session.",
  ttlMs:3600000,cacheScope:"public"
 }),origin);
 if(msg.method==="initialize"&&!modernProtocol)return reply(200,result(msg.id,{protocolVersion:protocolVersion,capabilities:{tools:{listChanged:false},resources:{listChanged:false}},serverInfo:{name:"QuOLab Nexus MCP",version:"0.3.0"}}),origin);
 if(msg.method==="ping"&&!modernProtocol)return reply(200,result(msg.id,{}),origin);
 if(msg.method==="tools/list"){const visible=clientAccess.clientId===null?toolDefs.filter(tool=>canUseTool(tool.name,clientAccess.permissions,clientAccess.clientId)):toolDefs.filter(tool=>["quolab.nexus.capabilities","quolab.nexus.task.submit","quolab.nexus.task.get","quolab.nexus.task.message","quolab.nexus.task.cancel"].includes(tool.name)&&canUseTool(tool.name,clientAccess.permissions,clientAccess.clientId));return reply(200,result(msg.id,{resultType:"complete",tools:visible,ttlMs:300000,cacheScope:"private",_meta:{"io.modelcontextprotocol/serverInfo":{name:"QuOLab Nexus MCP",version:"0.3.0"}}}),origin);}
 if(msg.method==="resources/list"){if(!clientAccess.permissions.has("read"))return reply(200,error(msg.id,-32003,"OAuth client permission denied"),origin);return reply(200,result(msg.id,{resultType:"complete",resources:[{uri:"quolab://ecosystem/catalog",name:"QuOLab ecosystem catalog",mimeType:"application/json"}],ttlMs:3600000,cacheScope:"public"}),origin);}
 if(msg.method==="resources/read"){if(!clientAccess.permissions.has("read"))return reply(200,error(msg.id,-32003,"OAuth client permission denied"),origin);const uri=String(msg.params?.uri||"");if(uri!=="quolab://ecosystem/catalog")return reply(200,error(msg.id,-32602,"Resource not found"),origin);return reply(200,result(msg.id,{resultType:"complete",contents:[{uri,mimeType:"application/json",text:JSON.stringify(clientAccess.clientId===null?catalog:externalCatalog(clientAccess.permissions))}],ttlMs:3600000,cacheScope:"public"}),origin);}
 if(msg.method==="tools/call"){const name=String(msg.params?.name||"");const args=msg.params?.arguments&&typeof msg.params.arguments==="object"&&!Array.isArray(msg.params.arguments)?msg.params.arguments:{};try{if(clientAccess.clientId!==null&&!["quolab.nexus.capabilities","quolab.nexus.task.submit","quolab.nexus.task.get","quolab.nexus.task.message","quolab.nexus.task.cancel"].includes(name))throw new Error("external_mcp_tool_not_exposed");return reply(200,result(msg.id,await callTool(name,args,db,user.id,token,clientAccess.permissions,clientAccess.clientId,clientAccess.callerType)),origin);}catch(e){return reply(200,result(msg.id,toolError(e instanceof Error?e.message:"tool_failed")),origin);}}
 return reply(200,error(msg.id,-32601,"Method not found"),origin);
});