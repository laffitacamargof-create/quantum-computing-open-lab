const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = p => fs.readFileSync(p, 'utf8');
const ui = read('quolab-nexus-connectors.html');
const core = read('quolab-nexus-connectors-core.js');
const protocol = read('quolab-nexus-core.js');
const index = read('index.html');
const tool = read('quolab-nexus-tool-connector.js');
const sql = read('quolab-nexus-connectors.sql');
const puzzle = read('quolab-nexus-quantum-puzzle.html');
const studio = read('quolab-nexus-app-studio.html');
const workflow = read('.github/workflows/validate-nexus-agent.yml');
const proxy = read('supabase/functions/quolab-nexus-connector-proxy/index.ts');
const guestOwnerGuard = read('supabase/migrations/20261207090435_allow_guest_connector_metadata_owner_guard.sql');

assert.match(ui, /Nexus Connectors/);
assert.match(ui, /id="bAddAI"/);
assert.match(ui, /id="bAddExt"/);
assert.match(ui, /id="bAddLoc"/);
assert.match(ui, /API.*EXTERNAL API.*No interface or local code/s);
const aiPane = ui.slice(ui.indexOf('id="p-ai"'), ui.indexOf('id="p-ext"'));
const extPane = ui.slice(ui.indexOf('id="p-ext"'), ui.indexOf('id="p-loc"'));
assert.ok(aiPane && extPane, 'AI and external API forms must be independent panes');
assert.doesNotMatch(aiPane + extPane, /loc-ui|loc-web|pyCode|INTERFACE|LOCAL LOGIC/i);
assert.match(ui, /function startCreate\(kind\)/);
assert.match(ui, /startCreate\('ext'\)/);
assert.match(ui, /startCreate\('ai'\)/);
assert.match(ui, /NC\.Make\.loc/);
assert.doesNotMatch(ui, /TOOL ASSIGNMENTS|renderAssignments|id="assignments"/);
assert.doesNotMatch(ui, /function renderAssignments\(\)/);
assert.doesNotMatch(ui, /id="ext-tools"|ASSIGN TO TOOLS \(REQUIRED\)|syncExtToolChoices/);
assert.match(ui, /function toolPicker\(r\)/);
assert.match(ui, /function normalizeExclusiveState\(\)/);
assert.match(ui, /NC\.Assignments\.init\(\)\.then\(async\(\)=>\{/);
assert.match(ui, /normalizeExclusiveState\(\);\s*await loadFounderRoutes\(\);\s*analyze\(\);render\(\)/);
assert.match(ui, /data-card-tool/);
assert.match(ui, /function setCardTool\(id,tool,enabled\).*NC\.Assignments\.bind/s);
assert.match(ui, /NC\.ai\.list\('chat'\)\.some/);
assert.match(ui, /AI API activated for QNexusAi/);
assert.doesNotMatch(ui, /keptAI/);
assert.doesNotMatch(ui, /let keptAI=false/);
assert.match(core, /if \(kind === 'ai'\) records\.sort/);
assert.match(core, /startAutoRefresh\(\)[\s\S]{0,2200}root\.setInterval\(refreshVisible, 10000\)/, 'Connector routes must poll Supabase every 10 seconds');
assert.match(core, /await this\._writeQueue\.catch\(\(\) => \{\}\);\s*await this\.refresh\(\{ routesOnly:true \}\)/, 'Route polling must recover from rejected writes before refreshing Supabase');
assert.match(core, /Assignments\.flush\(\)\.then\(\(\) => Assignments\.refresh\(\{routesOnly:true\}\)\)/, 'Cross-tab route notifications must reconcile after queued writes');

assert.match(ui, /NC\.Assignments\.bind\(id,tool,kind\)/);
assert.match(ui, /const persistIds=new Set\(\[String\(id\),\.\.\.displaced\.map\(String\)\]\)/);
assert.match(ui, /await NC\.Assignments\.flush\(\)/);
assert.match(ui, /record\.kind==='ext'&&next!==\x27off\x27/);
assert.match(ui, /snapshot\.filter\(r=>r\.kind==='ext'&&r\.id!==id/);
assert.doesNotMatch(ui, /data-ext-create-tool|ext-create-tools/);
assert.match(ui, /data-kind="\x27\+esc\(r\.kind\)/);
assert.match(ui, /NC\.Assignments\.unbind/);
assert.match(ui, /const moduleId=\(\{open_lab:'architect',notebook:'architect-pro',apps:'quantum-puzzle',published_app:'quantum-app',app_studio:'quantum-app-studio'\}\)\[tool\]/);
assert.match(ui, /connected\?\[\x27once\x27,\x27always\x27\]:\[\x27once\x27,\x27always\x27,\x27off\x27\]/);
const aiCreatePane = ui.slice(ui.indexOf('id="p-ai"'), ui.indexOf('id="p-ext"'));
const extCreatePane = ui.slice(ui.indexOf('id="p-ext"'), ui.indexOf('id="p-loc"'));
assert.doesNotMatch(aiCreatePane + extCreatePane, /data-tools|data-tool=/);
assert.match(ui, /CONNECTED TOOLS · SELECT ON THIS CARD/);
assert.match(ui, /ext-via/);
assert.match(ui, /function normalizeExternalBaseUrl\(value\)/);
assert.match(ui, /Enter a complete service URL/);
assert.match(ui, /type="url" inputmode="url"/);
assert.match(ui, /normalizeExternalBaseUrl\(\$\('ext-url'\)\.value\)/);
assert.match(ui, /Use an HTTPS URL without embedded credentials/);
assert.match(ui, /SHARE/);
assert.match(ui, /PENDING/);
assert.doesNotMatch(ui, /Main assistant|Fast backup|Quantum hardware A|Example device reader|sk-example/i);
assert.match(core, /AES-GCM/);
assert.match(core, /indexedDB/);
assert.match(core, /generateKey\(\{ name: 'AES-GCM', length: 256 \}, false/);
assert.match(core, /BroadcastChannel/);
assert.match(core, /nexus_connectors_v1/);
assert.match(core, /Bridge\.proxy/);
assert.match(core, /list\(kind, tool, id\)/);
assert.match(core, /setActive\(id, active\)/);
assert.match(core, /open_lab:\{cpu:1,qpu:1,storage:1\}, notebook:\{cpu:1,qpu:1,storage:1\}/);
assert.match(core, /replaced\.forEach\(oldId/);
assert.match(core, /normalize\(\) \{/);
assert.match(core, /All enabled AI providers failed in priority order/);
assert.match(core, /for \(const rec of connectors\)/);
assert.match(core, /parallel:false/);
assert.match(core, /Ordered failover/);
assert.doesNotMatch(core, /Promise\.any\(attempts\)/);
assert.doesNotMatch(core, /parallel:true/);
assert.match(core, /ai\.priority/);

assert.doesNotMatch(ui, /Only one AI API can be active for QNexusAi/i);
assert.match(ui, /Assign it to a tool later using the selector on its connector card/i);
assert.match(core, /mistral: \{ label: 'Mistral', url: 'https:\/\/api\.mistral\.ai\/v1\/chat\/completions'/);
assert.match(core, /openai: \{ label: 'OpenAI', url: 'https:\/\/api\.openai\.com\/v1\/chat\/completions'/);
assert.match(core, /openrouter: \{ label: 'OpenRouter', url: 'https:\/\/openrouter\.ai\/api\/v1\/chat\/completions'/);
assert.doesNotMatch(core, /huggingface:\s*\{\s*label:\s*'Hugging Face'/, 'Hugging Face CPU must not be registered as an AI provider');
assert.match(core, /isQcolMotor/);
assert.ok(core.includes("const requestedPath = String(path || '').trim();"));
assert.ok(core.includes("host === 'francilaffita1027-qcol-motor.hf.space'"));
assert.ok(core.includes("? '/health' : requestedPath"),
  'The QCOL Motor CPU health probe /qcol/health must be normalized to its actual /health route');
assert.match(core, /path: isQcolMotor \? 'health' : ''/);
assert.match(ui, /bHFCPUPreset/);
assert.match(ui, /https:\/\/francilaffita1027-qcol-motor\.hf\.space/);
assert.match(ui, /option value="classical"/);
assert.doesNotMatch(ui, /migrateQcolMotorCPUConnector/);
assert.doesNotMatch(ui, /r\.ext\.auth='bearer'/);
assert.match(ui, /NC\.Assignments\.init\(\)\.then\(async\(\)=>\{/);
assert.doesNotMatch(ui, /Inference Providers|Hugging Face Hub Preset|whoami-v2/);
assert.match(ui, /option value="mistral"/);
assert.match(ui, /option value="openai"/);
assert.match(ui, /option value="openrouter"/);
assert.match(core, /All compatible external APIs failed/);
assert.match(core, /r\.status >= 200 && r\.status < 400/,
  'A connector test must not mark HTTP 404 as a healthy endpoint');
assert.match(core, /endpoint_not_found/,
  'Connector test must distinguish an unknown route from a reachable healthy endpoint');
assert.match(core, /isNoiseLabMisassigned[\s\S]*QCOL Noise Lab is a noise-simulation API, not the classical CPU execution motor/,
  'The Noise Lab service must not be mistaken for the CPU execution motor');
assert.match(core, /wrongService[\s\S]*QCOL Noise Lab is not a CPU motor/,
  'Notebook CPU diagnostics must identify the Noise Lab/CPU service mismatch');
assert.match(core, /x\.status === 404 \? ' at ' \+ x\.path[\s\S]*?verify the connector base URL and API route/,
  'CPU connector 404 diagnostics must identify the missing API path');
assert.match(core, /No connector was changed automatically/,
  'A failed external connector must not silently switch to Founder or another provider');
assert.match(core, /reservation\.commit\(\)/);
assert.match(core, /reservation\.release\(\)/);
assert.match(index, /function aiNexusRecs\(tool\)/);
assert.match(index, /async function aiComplete\(messages, options\)/);
assert.match(index, /const connectors = founderFallbackApprovedForCurrentTask \? \[\] : aiNexusRecs/);
assert.match(index, /window\.confirm\([\s\S]*?founderFallbackApprovedForCurrentTask = true/);
assert.match(index, /No provider switch was made; the selected connector remains active/);
assert.match(index, /founderFallbackApprovedForCurrentTask = false/);
assert.match(index, /a\.provider = 'gateway';[\s\S]*?a\.model = 'auto'/);
assert.match(index, /Use the selected external AI connector directly/);
assert.match(core, /const CloudStore/);
assert.match(core, /const FounderRoutes/);
assert.match(core, /nexus_ai_provider_routes/);
assert.match(core, /\/functions\/v1\/quolab-nexus-founder-routes/);
assert.match(read('supabase/functions/quolab-nexus-founder-routes/index.ts'), /from\("nexus_founder_connector_routes"\)/);
assert.match(proxy, /from\("nexus_founder_connector_routes"\)/);
assert.doesNotMatch(core, /nexus_founder_connector_routes/,
  'Global Founder route records must be resolved through the protected Edge Function, not direct browser table access.');
assert.match(core, /quolab-nexus-connector-vault/);
assert.match(core, /\/functions\/v1\/quolab-nexus-connector-proxy/);
assert.match(index, /FounderRoutes\.request\(mod,kind/);
assert.doesNotMatch(index, /nexus_founder_connector_routes/,
  'The browser must not query global Founder route records directly; the Edge Function resolves them.');
assert.match(core, /quolab-nexus-founder-routes/);
assert.match(core, /published_app:\{cpu:1,qpu:1,storage:1\}/);
assert.match(core, /published_app:'quantum-app'/);
assert.match(ui, /published_app:'Quantum Publes'/);
assert.match(ui, /SET FOUNDER/);
assert.match(index, /const mod = appId \? 'quantum-app' : rootMod/);
assert.match(index, /Assignments\.get\('quantum-app', slot\)/);
assert.match(index, /QCOL_PUBLISH_READY/);
assert.match(index, /QCOL_STUDIO_SYNC_CANCEL/);
assert.match(index, /isNestedRelay/);
assert.match(puzzle, /__nexusNestedStudioRelay/);
assert.match(puzzle, /api\.request\('cpu'/);
assert.match(puzzle, /__nexusPublishedAppRelay/);
assert.match(puzzle, /quolab-nexus-tool-connector\.js\?v=20261206-app-runtime/);
assert.match(studio, /nexusModule:'quantum-app'/);
assert.match(studio, /No publication confirmation arrived/);
assert.match(core, /nexus_submit_connector/);
assert.match(protocol, /function brokerWindow/);
assert.match(protocol, /NEXUS_API_REQUEST/);
assert.match(protocol, /NEXUS_AI_CHAT/);
assert.doesNotMatch(index, /hdr-sources|src-modal|renderSources|openSources|closeSources|setAISource|nexus_ai_source|nexus_ai_direct_approved/);
assert.match(index, /Policy\.pick\('ai', tool/);
assert.doesNotMatch(index, /aiDirectApproved/);
assert.match(index, /Founder AI configuration for this task/);
assert.match(index, /NXC\(\)\.ai\.chat/);
assert.match(index, /OPENQ_API_REGISTER/);
assert.match(index, /OPENQ_API_REQUEST/);
assert.match(index, /slotInput === 'engine' \? 'cpu'/);
assert.match(index, /slotInput === 'quantum' \? 'qpu'/);
assert.match(index, /const key = apiMod \+ '\.' \+ slot/);
assert.match(tool, /engineRequestInfo/);
assert.ok(tool.includes("if (tool === 'nexus-connectors' && /^\\/health(?:\\/|$)/i.test(url.pathname)) return null;"),
  'Nexus Connectors health probes must reach the target directly, not the runtime API broker');
const guestWriteSql = read('supabase/migrations/20261207083857_restore_guest_connector_write_privileges.sql');
assert.ok(guestWriteSql.toLowerCase().includes('grant insert, update on table public.nexus_user_api_connections to authenticated;'));
assert.doesNotMatch(guestWriteSql, /grant .* to (?:anon|public)/i,
  'Guest connector writes must remain authenticated-session and RLS protected');
assert.match(tool, /nexusConnector/);
assert.match(puzzle, /api\.request\('cpu'/);
assert.match(puzzle, /module:'quantum-app'/);
assert.match(puzzle, /__nexusPublishedAppRelay:true/);
assert.match(studio, /nexus-hardware-select/);
assert.match(sql, /create schema if not exists private/i);
assert.match(sql, /security invoker/i);
assert.match(sql, /security definer/i);
assert.match(sql, /set search_path = ''/);
assert.match(sql, /enable row level security/i);
assert.doesNotMatch(workflow, /quolab-nexus-library\.html/);

const shellBuild = read('index.html').match(/const NEXUS_BUILD = '([^']+)'/);
assert.ok(shellBuild, 'index.html must declare the active shell build');
const sharedBuild = shellBuild[1];
for (const page of [
  'index.html',
  'quolab-nexus-projects.html',
  'quolab-nexus-architect.html',
  'quolab-nexus-quantum-notebook.html',
  'quolab-nexus-connectors.html',
  'quolab-nexus-account.html',
  'quolab-nexus-founder.html',
  'quolab-nexus-help.html',
  'quolab-nexus-quantum-puzzle.html',
  'quolab-nexus-app-studio.html',
]) {
  const html = read(page);
  assert.ok(html.includes(sharedBuild), page + ' must use the unified shared runtime build');
  assert.doesNotMatch(html, /quolab-nexus-(?:core|connectors-core|tool-connector)\.js\?v=[^'"]*(?:gate-import-projects-cachefix|hf-hub-account|notebook-edit-route-fix)/,
    page + ' must not load a stale shared runtime generation');
}
assert.doesNotMatch(read('quolab-nexus-quantum-notebook.html'), /brokerfix=/,
  'Quantum Notebook must use the same tool connector asset version as other modules');


// Guest routing uses the existing anonymous Supabase session, not an application account.
const guestRoutingSql = read('supabase/migrations/20261207080318_allow_anonymous_session_connector_routing.sql');
assert.match(core, /return value == null \|\| value === 'founder'[\s\S]*?\? 'founder'/,
  'An empty tool slot must resolve to the Founder default');
assert.match(core, /Guest sessions are first-class owners too: sync their local cloud connectors/);
assert.match(core, /cloudOwnerId:String\(row\.user_id \|\| ''\)/);
assert.match(core, /Previous guest connector could not be migrated to the shared browser session/);

assert.match(core, /localStorage\.getItem\(key\) \|\| sessionStorage\.getItem\(key\)/,
  'Every QuOLab tool tab must share one persistent anonymous session');
assert.doesNotMatch(core.slice(core.indexOf('async _accessToken()'), core.indexOf('async _headers()')), /sessionStorage\.setItem\(key/,
  'The guest token must persist in browser-wide localStorage, not per-tab sessionStorage');

assert.match(core, /async resolve\(kind\)[\s\S]*?action:'resolve'/);
assert.match(core, /if \(assigned === 'founder'\)[\s\S]*?FounderRoutes\.request\(moduleId,kind/,
  'Founder must be executed as the fallback when the tool has no direct assignment');
assert.match(core, /A direct tool assignment always wins/);
assert.match(ui, /await NC\.CloudStore\.save\(S\.get\(id\)\);\s*NC\.Assignments\.bind\(id,tool,kind\)/,
  'Connector metadata must be saved before the route RPC validates its ID');
assert.match(guestRoutingSql, /create policy "Session owners create own API connections"[\s\S]*?user_id=\(select auth\.uid\(\)\)/);
assert.match(guestRoutingSql, /create policy "Session owners read own connector routes"/);
assert.doesNotMatch(guestRoutingSql, /is_anonymous|registered authentication required|nexus_oauth_client_has_permission/);
assert.match(read('supabase/functions/quolab-nexus-founder-routes/index.ts'), /if\(action==="resolve"\)/);
assert.doesNotMatch(read('supabase/functions/quolab-nexus-founder-routes/index.ts'), /registered_user_required|active_account_required/);
assert.doesNotMatch(read('supabase/functions/quolab-nexus-connector-vault/index.ts'), /registered_user_required/);
assert.ok(!proxy.includes('user.is_anonymous===true') && !proxy.includes('registered_user_required'),
  'The Founder CPU proxy must support anonymous Supabase guest sessions');
assert.ok(proxy.includes('function withinRateLimit'), 'Anonymous CPU proxy calls must be rate-limited per session');
assert.ok(proxy.includes('if(authType!=="none")'), 'No-auth Founder connectors must not require Vault credentials');
assert.ok(ui.includes('option value="none">No authentication</option>'));
assert.ok(ui.includes("auth!=='none'"), 'The QCOL Motor preset must save without an API token');
assert.ok(ui.includes('function askFounderKey'));
assert.ok(ui.includes('AUTHORIZE & SET FOUNDER'));
assert.ok(guestOwnerGuard.includes("auth.uid() <> new.user_id"),
  'Connector metadata writes must remain strictly owned by the current auth.uid()');
assert.ok(guestOwnerGuard.includes("if v_is_anonymous then") && guestOwnerGuard.includes("return new;"),
  'Anonymous Supabase sessions must be allowed without an application profile');
assert.ok(guestOwnerGuard.includes("active_user_profile_required"),
  'Registered sessions must still require an active QuOLab profile');
const founderCpuDefaultSql = read('supabase/migrations/20261207092742_nexus_founder_cpu_system_default.sql');
assert.match(founderCpuDefaultSql, /https:\/\/francilaffita1027-qcol-motor\.hf\.space/);
assert.match(founderCpuDefaultSql, /where public\.nexus_founder_connector_routes\.connector_id is null/);
assert.match(read('supabase/functions/quolab-nexus-founder-routes/index.ts'), /system-default-cpu/);
assert.match(read('supabase/functions/quolab-nexus-connector-proxy/index.ts'), /system-default-cpu/);
assert.match(index, /if \(kind === 'cpu'\) return true/);
assert.doesNotMatch(index, /SET FOUNDER CPU.*Founder key/);




// A missing Founder default is configuration state, never a browser network failure.
assert.match(core, /NexusError\(missing\?'founder-route-missing'/,
  'The shared Founder broker must classify a missing Supabase default as configuration, not network failure.');
assert.match(index, /code === 'founder-route-missing' \? 'configuration'/);
assert.match(protocol, /if \(data\.code\) error\.code = String\(data\.code\)/);
assert.match(tool, /configurationFailure \? 'route_config_error' : 'network_error'/);
assert.match(index, /No existe un valor predeterminado Founder para \*\*' \+ missingSlot/);
assert.match(index, /No Founder default exists in Supabase for \*\*' \+ missingSlot/);
assert.match(index, /dedupeWindow = isFounderRouteMissing \? 120000/);


// Supabase is the source of truth for each tool/category box. During an outage,
// retain the last confirmed assignment for execution and lock assignment UI.
assert.match(core, /canEdit\(\)[\s\S]*?this\._lastError/);
assert.match(core, /routes-offline[\s\S]*?emitChange\(true\)/);
assert.match(core, /The last confirmed connector remains active/);
assert.match(core, /if \(previousValue === undefined\) delete this\._cache\[key\]/);
assert.match(ui, /function canEditRoutes\(\)/);
assert.match(ui, /data-card-tool=.*?disabled title="Connect and synchronize Supabase/s);
assert.match(ui, /if\(!canEditRoutes\(\)\).*?last confirmed assignment remains active/s);
assert.match(index, /function founderFallbackAllowed\(mod, kind\) \{ return true; \}/);
assert.match(index, /\bQUANTUM PUBLES\b/);
assert.match(index, /screen:'quantum-puzzle'[\s\S]*?title:'🧩 QUANTUM PUBLES'/,
  'The Quantum Publes menu card must remain present with its correct display name.');
assert.match(puzzle, /<title>QuOLab Nexus — Quantum Publes<\/title>/);
assert.match(puzzle, /window\.NEXUS_MODULE_BUILD/);
assert.doesNotMatch(puzzle, /window\.window\.window/);

console.log('QuOLab Nexus connectors checks passed.');
