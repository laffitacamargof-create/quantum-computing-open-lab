const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const files = {
  shell: read('index.html'),
  notebook: read('quolab-nexus-quantum-notebook.html'),
  openLab: read('quolab-nexus-architect.html'),
  researcher: read('quolab-nexus-circuit-researcher.html'),
  account: read('quolab-nexus-account.html'),
  appStudio: read('quolab-nexus-app-studio.html'),
  connectors: read('quolab-nexus-connectors.html'),
  founder: read('quolab-nexus-founder.html'),
  help: read('quolab-nexus-help.html'),
  projects: read('quolab-nexus-projects.html'),
  puzzle: read('quolab-nexus-quantum-puzzle.html')
};
const checks = [];
function check(name, fn) { try { fn(); checks.push({name,ok:true}); console.log('ok  ',name); } catch (e) { checks.push({name,ok:false}); console.error('FAIL',name,'-',e.message); process.exitCode=1; } }
function has(s, pattern, message) { if (!pattern.test(s)) throw new Error(message); }
check('Shell registers dedicated Researcher iframe route', () => {
  has(files.shell, /'circuit-researcher'\s*:\s*'quolab-nexus-circuit-researcher\.html'/, 'Missing MODULES route');
  has(files.shell, /id="screen-circuit-researcher"/, 'Missing screen container');
});
check('All active modules advertise the same build as the Nexus shell', () => {
  const build = files.shell.match(/const NEXUS_BUILD = '([^']+)'/)[1];
  for (const name of ['notebook','openLab','account','appStudio','connectors','founder','help','projects','puzzle']) {
    const match = files[name].match(/window\.NEXUS_MODULE_BUILD\s*=\s*'([^']+)'/);
    if (!match || match[1] !== build) throw new Error(name+' module build does not match shell build');
  }
});
check('Shell only accepts circuit research requests from the two editor iframes', () => {
  has(files.shell, /OPENQ_OPEN_CIRCUIT_RESEARCH[\s\S]{0,500}iframes\.architect[\s\S]{0,220}architect-pro/, 'Missing source validation or route handoff');
});
check('Notebook exposes Research action on visual circuit cells', () => {
  has(files.notebook, /function openCircuitResearch\(cellId\)/, 'Missing notebook adapter');
  has(files.notebook, /openCircuitResearch\('\$\{cell\.id\}'\)/, 'Missing cell Research action');
  has(files.notebook, /out\.c=\[q\];out\.t=\[q2\]/, 'Missing controlled-gate mapping');
});
check('Notebook preserves numeric RX/RY/RZ parameters', () => {
  has(files.notebook, /function parseResearchAngle\(value\)/, 'Missing safe angle parser');
  has(files.notebook, /add\(m\[1\]\.toUpperCase\(\),\+m\[3\],undefined,undefined,\[angle\]\)/, 'Rotation angle not preserved');
});
check('Both editors expand theoretical gates into primitive researcher operations', () => {
  has(files.notebook, /function expandResearchTheoretical\(g\)/, 'Notebook theoretical-gate adapter missing');
  has(files.openLab, /function expandResearchTheoretical\(g\)/, 'Open Lab theoretical-gate adapter missing');
  has(files.notebook, /TGN\.flatten\(ver,/, 'Notebook does not flatten theoretical gate definitions');
  has(files.openLab, /TGL\.flatten\(ver,/, 'Open Lab does not flatten theoretical gate definitions');
});
check('Quantum Open Lab exposes Research action and circuit adapter', () => {
  has(files.openLab, /id="btn-circuit-research"/, 'Missing toolbar action');
  has(files.openLab, /function openCircuitResearcher\(\)/, 'Missing Open Lab adapter');
  has(files.openLab, /OPENQ_OPEN_CIRCUIT_RESEARCH/, 'Missing shell handoff');
});
check('Researcher confirms the shell build handshake and avoids forced cache reloads', () => {
  has(files.researcher, /NEXUS_MODULE_BUILD/, 'Missing shell build handshake');
  has(files.researcher, /URLSearchParams\(location\.search\)/, 'Missing shell build query parsing');
});
check('Researcher accepts only same-origin host circuit messages and replies with load status', () => {
  has(files.researcher, /e\.origin !== location\.origin/, 'Missing same-origin check');
  has(files.researcher, /QUOLAB_RESEARCH_CIRCUIT/, 'Missing circuit receiver');
  has(files.researcher, /QUOLAB_RESEARCH_LOADED/, 'Missing load acknowledgement');
});
check('Researcher exposes acknowledged AI load, playback and state operations', () => {
  has(files.researcher, /QUOLAB_RESEARCH_AGENT_ACTION/, 'Missing AI operation receiver');
  has(files.researcher, /getResearchSnapshot/, 'Missing structured state receipt');
  has(files.researcher, /OPENQ_AI_ACTION_ACK/, 'Missing AI operation acknowledgement');
});
check('Researcher Return and Save persists a snapshot and restores the invoking module', () => {
  has(files.researcher, /btn-return-save/, 'Missing Return and Save control');
  has(files.researcher, /QUOLAB_RESEARCH_RETURN/, 'Missing return message');
  has(files.shell, /quolab\.circuit_researcher\.last\./, 'Missing local snapshot persistence');
  has(files.shell, /nav\(sourceModule\)/, 'Missing source module return');
});
check('Notebook handoff preserves the originating cell identity', () => {
  has(files.notebook, /sourceCellId:String\(cellId\)/, 'Missing notebook cell identity');
  has(files.shell, /sourceCellId:String\(d\.sourceCellId/, 'Missing shell cell relay');
});

check('All inline scripts parse without syntax errors', () => {
  for (const [name, html] of Object.entries(files)) {
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    for (let i=0;i<scripts.length;i++) {
      if (/\btype=["']importmap["']/i.test(scripts[i][0])) continue;
      const source=scripts[i][1].trim();
      if (source) new vm.Script(source,{filename:name+' inline script '+(i+1)});
    }
  }
});
console.log(checks.filter(x=>x.ok).length+' integration checks passed');
if (checks.some(x=>!x.ok)) process.exitCode=1;
