'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const noise = fs.readFileSync('quolab-nexus-noise.js', 'utf8');
assert.match(noise, /r\.status === 404[\s\S]*noise_api|r\.status === 404[\s\S]*HTTP 404/i,
  'A missing noise API health route must fail fast instead of polling for minutes');
assert.match(noise, /Math\.min\(maxMs \|\| 18000, 18000\)/,
  'Remote health recovery must be bounded');
assert.match(noise, /server_unavailable[\s\S]*simulateBrowser/,
  'Remote execution failure must preserve the local browser simulator fallback');
assert.match(noise, /fillEngines\(\); \/\/ no despertar el servidor remoto al abrir/,
  'Opening the noise dialog must not wake an optional remote server');
assert.match(noise, /if \(!r\.ok\)[\s\S]*endpoint not found/,
  'Non-success HTTP responses must not be treated as successful noise results');

const sync = fs.readFileSync('quolab-nexus-repo-sync.js', 'utf8');
assert.match(sync, /var attempts = method === 'GET' \? 3 : 1/,
  'Read-only repository requests must retry transient network failures');
assert.match(sync, /var maxAttempts = 3/,
  'Notebook content retrieval must have bounded retries');
const projects = fs.readFileSync('quolab-nexus-projects.html', 'utf8');
assert.match(projects, /RepoSync\.getCached\(\).*\.map\(fromRow\)/,
  'Projects must paint a local snapshot before cloud refresh');
assert.match(projects, /},35000\);/,
  'Projects loading watchdog must accommodate bounded retry windows');

console.log('PASS: noise endpoint failure is bounded and falls back locally; project reads recover from cache');
