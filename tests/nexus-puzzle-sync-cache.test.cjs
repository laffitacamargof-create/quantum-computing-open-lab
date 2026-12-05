'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const puzzle = fs.readFileSync('quolab-nexus-quantum-puzzle.html', 'utf8');
const build = puzzle.match(/window\.window\.window\.NEXUS_MODULE_BUILD\s*=\s*['"]([^'"]+)['"]/);
assert.ok(build, 'Quantum Puzzle must declare the ecosystem module build');
assert.match(puzzle, /const\s+syncBuild\s*=\s*window\.NEXUS_MODULE_BUILD\s*\|\|\s*new URLSearchParams\(location\.search\)\.get\(['"]v['"]\)/,
  'Quantum Puzzle sync must use the current build, with the iframe query as fallback');
assert.match(puzzle, /const\s+syncModuleUrl\s*=\s*['"]\.\/quolab-nexus-quantum-sync\.js\?v=['"]\s*\+\s*encodeURIComponent\(syncBuild\)/,
  'Quantum Sync import must carry the cache-busting build identifier');
assert.match(puzzle, /await import\(syncModuleUrl\)/,
  'Quantum Puzzle must import the cache-busted Quantum Sync module');
assert.doesNotMatch(puzzle, /quolab-nexus-quantum-sync\.js\?v=20261118/,
  'Quantum Puzzle must not retain the stale fixed November cache key');

assert.match(puzzle, /id="studioIframe"[^>]*src="about:blank"/,
  'The nested Studio iframe must not start from a stale hard-coded URL');
assert.match(puzzle, /const\\s+studioBuild\\s*=\\s*window\\.NEXUS_MODULE_BUILD\\s*\\|\\|\\s*new URLSearchParams\\(location\\.search\\)\\.get\\(['"]v['"]\\)/,
  'The nested Studio must use the shared ecosystem build');
assert.match(puzzle, /studioIframe\\.src\\s*=\\s*['"]quolab-nexus-app-studio\\.html\\?v=['"]\\s*\\+\\s*encodeURIComponent\\(studioBuild\\)/,
  'The nested Studio URL must carry the cache-busting build identifier');
assert.doesNotMatch(puzzle, /quolab-nexus-app-studio\\.html\\?v=202611/,
  'The nested Studio must not retain a fixed November cache key');

console.log('PASS: Quantum Puzzle Quantum Sync import follows the shared ecosystem build');
