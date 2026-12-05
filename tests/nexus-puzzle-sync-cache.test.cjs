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
console.log('PASS: Quantum Puzzle Quantum Sync import follows the shared ecosystem build');
