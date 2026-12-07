const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}
global.window = global;
global.crypto = webcrypto;
global.localStorage = new MemoryStorage();
global.BroadcastChannel = class { postMessage() {} close() {} };
global.document = { currentScript: { src: 'https://example.test/quolab-nexus-connectors-core.js' } };
require('../../quolab-nexus-connectors-core.js');

(async () => {
  const NC = global.QuOLabNexusConnectors;
  NC.Assignments._ready = true;
  NC.Assignments._cache = Object.create(null);
  NC.Assignments._revision = Object.create(null);
  // Mock the Supabase RPC while retaining the real validation and cache logic.
  NC.Community.configure({ url:'https://supabase.example.test', anon:'test-key' });
  NC.Assignments._headers = async () => ({ apikey:'test-key', Authorization:'Bearer test-token', 'Content-Type':'application/json', Prefer:'return=representation' });
  NC.Assignments.refresh = async () => true;
  let fetchedUrl = '';
  global.fetch = async (url, options={}) => {
    const target = String(url);
    if (target.includes('/rpc/nexus_set_connector_route')) {
      const body = JSON.parse(options.body || '{}');
      const key = body.p_module_id + '.' + body.p_resource_kind;
      const revision = Number(NC.Assignments._revision[key] || 0) + 1;
      NC.Assignments._revision[key] = revision;
      return new Response(JSON.stringify({ module_id:body.p_module_id, resource_kind:body.p_resource_kind, connector_ids:body.p_connector_ids || [], revision }), { status:200, headers:{'Content-Type':'application/json'} });
    }
    fetchedUrl = target;
    return new Response('ok', { status:200, headers:{'Content-Type':'application/json'} });
  };
  const make = async (name, category, tools=[]) => {
    const rec = await NC.Make.ext({ name, category, baseUrl:'https://api.example.test/v1', auth:'apikey', tools, usage:'always' });
    NC.Store.upsert(rec);
    return rec;
  };
  const cpu1 = await make('CPU-1','classical');
  const cpu2 = await make('CPU-2','classical');
  NC.Assignments.bind(cpu1.id,'open_lab','cpu');
  NC.Assignments.bind(cpu2.id,'open_lab','cpu');
  assert.equal(NC.Assignments.get('architect','cpu'), cpu2.id);
  assert.equal(NC.Store.get(cpu1.id).tools.includes('open_lab'), false);
  assert.equal(NC.Store.get(cpu1.id).usage, 'always', 'replacing a slot must not disable the displaced connector');
  // Rapid consecutive changes to one slot must persist only the newest selection.
  NC.Assignments.set('architect','cpu',cpu1.id);
  NC.Assignments.set('architect','cpu',cpu2.id);
  await NC.Assignments.flush();
  assert.equal(NC.Assignments.get('architect','cpu'), cpu2.id);
  assert.equal(NC.Store.get(cpu1.id).tools.includes('open_lab'), false, 'displaced connector must lose only this tool assignment');
  assert.equal(NC.Store.get(cpu2.id).tools.includes('open_lab'), true, 'latest connector must retain this tool assignment');
  NC.Assignments.bind(cpu1.id,'notebook','cpu');
  assert.equal(NC.Assignments.get('architect','cpu'), cpu2.id, 'assigning another tool must not overwrite the first tool route');
  NC.Assignments.bind(cpu1.id,'apps','cpu');
  NC.Assignments.bind(cpu2.id,'apps','cpu');
  assert.deepEqual(NC.Assignments.get('quantum-puzzle','cpu'), [cpu1.id,cpu2.id]);

  const qpu1 = await make('QPU-1','quantum');
  const qpu2 = await make('QPU-2','quantum');
  NC.Assignments.bind(qpu1.id,'notebook','qpu');
  assert.equal(NC.Assignments.get('architect-pro','qpu'), qpu1.id);
  NC.Assignments.bind(qpu1.id,'open_lab','qpu');
  NC.Assignments.bind(qpu1.id,'apps','qpu');
  NC.Assignments.bind(qpu2.id,'apps','qpu');
  assert.deepEqual(NC.Assignments.get('quantum-puzzle','qpu'), [qpu1.id,qpu2.id]);

  const storage1 = await make('Storage-1','storage');
  const storage2 = await make('Storage-2','storage');
  NC.Assignments.bind(storage1.id,'open_lab','storage');
  NC.Assignments.bind(storage2.id,'open_lab','storage');
  assert.equal(NC.Assignments.get('architect','storage'), storage2.id);
  NC.Assignments.bind(storage1.id,'notebook','storage');
  NC.Assignments.bind(storage1.id,'app_studio','storage');
  NC.Assignments.bind(storage2.id,'app_studio','storage');
  assert.equal(NC.Assignments.get('quantum-app-studio','storage'), storage2.id);
  NC.Assignments.bind(storage1.id,'apps','storage');
  NC.Assignments.bind(storage2.id,'apps','storage');
  assert.deepEqual(NC.Assignments.get('quantum-puzzle','storage'),[storage1.id,storage2.id]);

  assert.throws(() => NC.Assignments.set('architect','cpu',[cpu1.id,cpu2.id]), /only allows 1 CPU/);
  global.localStorage.setItem('nexus_assignments_v1', JSON.stringify({architect:{cpu:[cpu1.id,cpu2.id],storage:[storage1.id,storage2.id]},'quantum-puzzle':{cpu:[cpu1.id,cpu2.id],qpu:[qpu1.id,qpu2.id]}}));
  const routeSnapshot = {
    architectCpu:NC.Assignments.get('architect','cpu'),
    architectStorage:NC.Assignments.get('architect','storage'),
    puzzleCpu:NC.Assignments.get('quantum-puzzle','cpu'),
    puzzleQpu:NC.Assignments.get('quantum-puzzle','qpu')
  };
  NC.Assignments.normalize();
  assert.deepEqual(NC.Assignments.get('architect','cpu'), routeSnapshot.architectCpu);
  assert.deepEqual(NC.Assignments.get('architect','storage'), routeSnapshot.architectStorage);
  assert.deepEqual(NC.Assignments.get('quantum-puzzle','cpu'), routeSnapshot.puzzleCpu);
  assert.deepEqual(NC.Assignments.get('quantum-puzzle','qpu'), routeSnapshot.puzzleQpu);
  NC.Store.patch(cpu1.id, r => { r.usage='off'; });
  assert.throws(() => NC.Assignments.bind(cpu1.id,'open_lab','cpu'), /Enable the connector/);
  NC.Store.remove(cpu2.id);
  await NC.Assignments.flush();
  assert.equal(NC.Assignments.get('quantum-puzzle','cpu').map(String).includes(String(cpu2.id)), false);
  assert.equal(NC.Assignments.get('architect','cpu') === cpu2.id, false);

  // Route-status validation must work after refresh without throwing a stale
  // ReferenceError from an undeclared options object.
  NC.Assignments.set('architect','cpu','founder');
  NC.FounderRoutes.resolve = async kind => ({ id:'founder-'+kind, service_kind:kind, endpoint_url:'https://founder.example.test', auth_type:'none', enabled:true, display_name:'Founder '+kind.toUpperCase(), config:{} });
  await assert.doesNotReject(async () => {
    const status = await NC.validateAssignedRoute('architect','cpu','open_lab');
    assert.equal(status.source, 'founder');
  });
  const routeCpu = await make('Route CPU','classical');
  NC.Assignments.set('architect','cpu','founder');
  NC.Assignments.bind(routeCpu.id,'open_lab','cpu');
  await NC.Assignments.flush();
  await NC.ext.request({tool:'open_lab',connector:routeCpu.id,kind:'cpu',path:'/admin'});
  assert.equal(fetchedUrl,'https://api.example.test/v1/admin');
  await assert.rejects(
    NC.ext.request({tool:'open_lab',connector:routeCpu.id,path:'/run'}),
    e => e.code === 'assignment-required'
  );
  const unassignedCpu = await make('Unassigned CPU','classical');
  await assert.rejects(
    NC.requestAssigned({moduleId:'architect',kind:'cpu',tool:'open_lab',connector:unassignedCpu.id,path:'/run'}),
    e => e.code === 'not-assigned'
  );
  NC.Store.remove(unassignedCpu.id);
  NC.Store.remove(routeCpu.id);

  for (const host of ['127.0.0.1','10.0.0.5','169.254.169.254','192.168.1.10','100.64.0.1','198.18.0.1','224.0.0.1']) {
    const privateUrl = await make('Private URL '+host,'classical');
    NC.Store.patch(privateUrl.id,r=>{r.ext.baseUrl='https://'+host+'/v1';});
    NC.Assignments.bind(privateUrl.id,'open_lab','cpu');
    await assert.rejects(
      NC.ext.request({tool:'open_lab',connector:privateUrl.id,kind:'cpu',path:'/run'}),
      e => e.code === 'scope'
    );
    NC.Store.remove(privateUrl.id);
  }

  const credentialUrl = await make('Credential URL','classical');
  NC.Store.patch(credentialUrl.id,r=>{r.ext.baseUrl='https://user:pw@api.example.test/v1';});
  NC.Assignments.bind(credentialUrl.id,'open_lab','cpu');
  await assert.rejects(
    NC.ext.request({tool:'open_lab',connector:credentialUrl.id,kind:'cpu',path:'/run'}),
    e => e.code === 'scope'
  );
  NC.Store.remove(credentialUrl.id);

  const publishedCpu = await make('Published App CPU','classical');
  NC.Assignments.bind(publishedCpu.id,'published_app','cpu');
  assert.equal(NC.Assignments.get('quantum-app','cpu'), publishedCpu.id);
  const publishedStorage = await make('Published App Storage','storage');
  NC.Assignments.bind(publishedStorage.id,'published_app','storage');
  assert.equal(NC.Assignments.get('quantum-app','storage'), publishedStorage.id);
  assert.equal(NC.Assignments.get('quantum-puzzle','cpu').includes(publishedCpu.id), false);

  const ai = await NC.Make.ai({name:'AI once',provider:'other',usage:'once'});
  const ai2 = await NC.Make.ai({name:'AI backup',provider:'other',usage:'always'});
  ai.ai.priority = 200; ai2.ai.priority = 100;
  NC.Store.upsert(ai); NC.Store.upsert(ai2);
  assert.equal(ai.usage,'always');
  assert.deepEqual(NC.ai.list('chat').map(x=>x.id).slice(0,2),[ai2.id,ai.id]);
  assert.equal(typeof NC.Vault.open,'undefined');
  assert.equal(typeof NC.ext._headers,'undefined');
  assert.equal(typeof NC.ext._url,'undefined');

  const offCpu = await make('Disabled CPU','classical');
  NC.Assignments.bind(offCpu.id,'open_lab','cpu');
  NC.Store.patch(offCpu.id,r=>{r.usage='off';});
  let routeError;
  try { await NC.requestAssigned({moduleId:'architect',kind:'cpu',tool:'open_lab',path:'/run'}); }
  catch (e) { routeError=e.code; }
  assert.equal(routeError,'assigned-unavailable');
  NC.Store.remove(offCpu.id);
  NC.Store.remove(publishedCpu.id);
  NC.Store.remove(publishedStorage.id);
  await NC.Assignments.flush();
  console.log('Nexus Connectors slot and API boundary checks passed');
})().catch(err => { console.error(err); process.exitCode=1; });
